import crypto from 'node:crypto'

import { env } from '../config/env'
import { prisma } from '../config/prisma'

/**
 * Integração com a Asaas, no mesmo modelo do HomologaFast: cobrança avulsa com
 * `billingType: UNDEFINED` (a pessoa escolhe Pix, cartão ou boleto na fatura
 * hospedada da Asaas, a `invoiceUrl`) e confirmação por webhook.
 */

/** Erro da API da Asaas com os `code`s de `errors` preservados (ex: "invalid_customer"). */
export class AsaasApiError extends Error {
  codes: string[]
  constructor(message: string, codes: string[] = []) {
    super(message)
    this.codes = codes
  }
}

export function asaasConfigurado(): boolean {
  return Boolean(env.ASAAS_API_KEY)
}

async function asaasRequest<T>(caminho: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  if (!env.ASAAS_API_KEY) throw new Error('ASAAS_API_KEY não configurada.')
  const res = await fetch(`${env.ASAAS_API_BASE_URL}${caminho}`, {
    method: options.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', access_token: env.ASAAS_API_KEY, 'User-Agent': 'NectOne' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const errors = (data as { errors?: { code?: string; description?: string }[] })?.errors ?? []
    const message = errors[0]?.description ?? `Erro na API da Asaas (${res.status}).`
    throw new AsaasApiError(message, errors.map((e) => e.code).filter((c): c is string => Boolean(c)))
  }
  return data as T
}

// ── Webhook ──────────────────────────────────────────────────────────────────

export interface AsaasPaymentObject {
  id: string
  customer: string
  value: number
  netValue?: number
  billingType: string
  status: string
  invoiceUrl?: string
  externalReference?: string | null
}

export interface AsaasWebhookPayload {
  event: string
  payment?: AsaasPaymentObject
}

/** Compara o header `asaas-access-token` com o token configurado. Sem token configurado, recusa tudo. */
export function validarTokenWebhook(headerToken: string | undefined): boolean {
  const segredo = env.ASAAS_WEBHOOK_TOKEN
  if (!segredo || !headerToken) return false
  const a = Buffer.from(headerToken)
  const b = Buffer.from(segredo)
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

// ── Customer ─────────────────────────────────────────────────────────────────

interface UsuarioAsaas {
  id: string
  name: string
  email: string
  cpf: string
}

async function getOrCreateCustomer(usuario: UsuarioAsaas): Promise<string> {
  const salvo = await prisma.user.findUnique({ where: { id: usuario.id }, select: { asaasCustomerId: true } })
  if (salvo?.asaasCustomerId) return salvo.asaasCustomerId

  const customer = await asaasRequest<{ id: string }>('/customers', {
    method: 'POST',
    body: { name: usuario.name, email: usuario.email, cpfCnpj: usuario.cpf, externalReference: usuario.id },
  })
  await prisma.user.update({ where: { id: usuario.id }, data: { asaasCustomerId: customer.id } })
  return customer.id
}

/**
 * Roda `fn` com o customer da Asaas do usuário. Se a Asaas responder
 * "invalid_customer" (customer apagado no painel), cria outro e tenta uma vez mais.
 */
async function comCustomer<T>(usuario: UsuarioAsaas, fn: (customerId: string) => Promise<T>): Promise<T> {
  const customerId = await getOrCreateCustomer(usuario)
  try {
    return await fn(customerId)
  } catch (error) {
    if (error instanceof AsaasApiError && error.codes.includes('invalid_customer')) {
      await prisma.user.update({ where: { id: usuario.id }, data: { asaasCustomerId: null } })
      return fn(await getOrCreateCustomer(usuario))
    }
    throw error
  }
}

// ── Cobrança ─────────────────────────────────────────────────────────────────

/** Cobrança avulsa do ingresso. `externalReference` = id da inscrição (o webhook acha a inscrição por ele). */
export async function criarCobrancaIngresso(params: {
  usuario: UsuarioAsaas
  valor: number
  descricao: string
  inscricaoId: string
  vencimento: Date
}): Promise<{ id: string; invoiceUrl: string; status: string }> {
  return comCustomer(params.usuario, (customerId) =>
    asaasRequest('/payments', {
      method: 'POST',
      body: {
        customer: customerId,
        billingType: 'UNDEFINED',
        value: params.valor,
        dueDate: params.vencimento.toISOString().slice(0, 10),
        description: params.descricao,
        externalReference: params.inscricaoId,
      },
    }),
  )
}

/** Busca a cobrança direto na Asaas (fonte da verdade, independente do payload do webhook). */
export async function buscarCobranca(paymentId: string): Promise<AsaasPaymentObject> {
  return asaasRequest<AsaasPaymentObject>(`/payments/${encodeURIComponent(paymentId)}`)
}

/** Apaga uma cobrança ainda não paga (desistência antes de pagar). Falha silenciosa: só limpeza. */
export async function removerCobranca(paymentId: string): Promise<void> {
  try {
    await asaasRequest(`/payments/${paymentId}`, { method: 'DELETE' })
  } catch (error) {
    console.error('[Asaas] Não foi possível remover a cobrança', paymentId, error)
  }
}

/** CPF (11) ou CNPJ (14) com dígitos verificadores válidos. */
export function documentoValido(valor: string): boolean {
  const d = valor.replace(/\D/g, '')
  if (/^(\d)\1+$/.test(d)) return false
  const digito = (base: string, pesos: number[]) => {
    const soma = base.split('').reduce((acc, n, i) => acc + Number(n) * pesos[i], 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }
  if (d.length === 11) {
    const p1 = [10, 9, 8, 7, 6, 5, 4, 3, 2]
    const p2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2]
    return digito(d.slice(0, 9), p1) === Number(d[9]) && digito(d.slice(0, 10), p2) === Number(d[10])
  }
  if (d.length === 14) {
    const p1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const p2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    return digito(d.slice(0, 12), p1) === Number(d[12]) && digito(d.slice(0, 13), p2) === Number(d[13])
  }
  return false
}
