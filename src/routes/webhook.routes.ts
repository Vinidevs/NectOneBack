import { Router } from 'express'

import { AsaasWebhookPayload, validarTokenWebhook } from '../services/asaas.service'
import { PagamentoService } from '../services/pagamento.service'

const router = Router()
const pagamentoService = new PagamentoService()

// A Asaas reenvia o evento enquanto não recebe 200, e pausa a fila depois de
// várias falhas. Por isso: token inválido = 401; qualquer outra coisa = 200
// (o erro fica registrado em pagamento_eventos para reprocessar).
router.post('/webhooks/asaas', async (req, res) => {
  if (!validarTokenWebhook(req.headers['asaas-access-token'] as string | undefined)) {
    res.status(401).json({ error: 'Unauthorized.' })
    return
  }
  await pagamentoService.processarWebhook(req.body as AsaasWebhookPayload)
  res.status(200).json({ received: true })
})

export default router
