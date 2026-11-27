import type { RequestHandler } from 'express'
import { rateLimit } from 'express-rate-limit'

import { env } from '../config/env'

/**
 * Limites por IP contra força bruta e abuso. Nos testes ficam desligados (a
 * suíte faz centenas de requisições do mesmo IP). O IP real vem do Caddy via
 * X-Forwarded-For (ver `trust proxy` em app.ts).
 */
function limite(janelaMin: number, max: number, mensagem: string, soFalhas = false): RequestHandler {
  if (env.NODE_ENV === 'test') return (_req, _res, next) => next()
  return rateLimit({
    windowMs: janelaMin * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { message: mensagem },
    // Login certo não conta: várias pessoas na mesma rede (mesmo IP) não se bloqueiam.
    skipSuccessfulRequests: soFalhas,
  })
}

/** Logins errados: 10 a cada 15 min por IP (os certos não contam). */
export const limiteLogin = limite(15, 10, 'Muitas tentativas de login. Aguarde alguns minutos e tente de novo.', true)

/** Cadastro e recuperação de senha: 10 por hora por IP (cada pedido pode disparar e-mail). */
export const limiteContaSensivel = limite(60, 10, 'Muitas solicitações. Tente novamente mais tarde.')

/** Geral da API: 600 requisições por minuto por IP. */
export const limiteGeral = limite(1, 600, 'Muitas requisições. Tente novamente em instantes.')
