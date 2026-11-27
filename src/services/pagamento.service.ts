import { prisma } from '../config/prisma'
import { AsaasWebhookPayload } from './asaas.service'
import { InscricaoService } from './inscricao.service'
import { ListaEsperaService } from './listaEspera.service'

/**
 * Eventos de webhook da Asaas que mexem nas inscrições. A cobrança é criada com
 * `externalReference` = id da inscrição, então é por ele que achamos a inscrição.
 */
export class PagamentoService {
  private inscricaoService = new InscricaoService()
  private listaEspera = new ListaEsperaService()

  async processarWebhook(payload: AsaasWebhookPayload): Promise<void> {
    const log = await prisma.pagamentoEvento
      .create({
        data: { tipo: payload.event ?? 'desconhecido', paymentId: payload.payment?.id ?? null, payload: payload as object },
      })
      .catch(() => null)

    try {
      await this.tratar(payload)
      if (log) await prisma.pagamentoEvento.update({ where: { id: log.id }, data: { processado: true } }).catch(() => {})
    } catch (error) {
      console.error('[Asaas Webhook] Erro ao processar evento:', error)
      if (log) {
        await prisma.pagamentoEvento
          .update({ where: { id: log.id }, data: { erro: String((error as Error)?.message ?? error).slice(0, 500) } })
          .catch(() => {})
      }
    }
  }

  private async tratar(payload: AsaasWebhookPayload) {
    const payment = payload.payment
    if (!payment) return

    const inscricao = await this.acharInscricao(payment.externalReference, payment.id)
    if (!inscricao) {
      console.warn('[Asaas Webhook] Pagamento sem inscrição correspondente:', payment.id, payment.externalReference)
      return
    }

    switch (payload.event) {
      case 'PAYMENT_CONFIRMED':
      case 'PAYMENT_RECEIVED':
        if (inscricao.status === 'PENDENTE_PAGAMENTO') {
          await this.inscricaoService.confirmarPagamento(inscricao.id, payment.id, payment.value)
        }
        return

      // Fatura vencida ou apagada antes de pagar: libera a reserva.
      case 'PAYMENT_OVERDUE':
      case 'PAYMENT_DELETED':
        if (inscricao.status === 'PENDENTE_PAGAMENTO') {
          await prisma.inscricao.update({ where: { id: inscricao.id }, data: { status: 'CANCELADA', checkoutUrl: null } })
        }
        return

      // Dinheiro devolvido: a vaga deixa de ser da pessoa e vai para a fila.
      case 'PAYMENT_REFUNDED':
      case 'PAYMENT_CHARGEBACK_REQUESTED':
      case 'PAYMENT_CHARGEBACK_DONE':
        if (inscricao.status === 'CONFIRMADA') {
          await prisma.inscricao.update({ where: { id: inscricao.id }, data: { status: 'CANCELADA' } })
          await this.listaEspera.promover(inscricao.eventoId).catch((e) => console.error(e))
        }
        return

      default:
        console.log('[Asaas Webhook] Evento ignorado:', payload.event)
    }
  }

  private async acharInscricao(externalReference: string | null | undefined, paymentId: string) {
    if (externalReference) {
      const porReferencia = await prisma.inscricao.findUnique({ where: { id: externalReference } }).catch(() => null)
      if (porReferencia) return porReferencia
    }
    return prisma.inscricao.findUnique({ where: { asaasPaymentId: paymentId } })
  }
}
