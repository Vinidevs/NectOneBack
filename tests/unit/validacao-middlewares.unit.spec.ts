import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { ZodError } from 'zod'

const SEGREDO_FICTICIO = 'segredo-ficticio-somente-para-testes'

jest.mock('../../src/config/env', () => ({
  env: {
    NODE_ENV: 'test',
    JWT_SECRET: 'segredo-ficticio-somente-para-testes',
    JWT_EXPIRES_IN: '1h',
  },
}))

import { AppError } from '../../src/errors/AppError'
import { authMiddleware, optionalAuthMiddleware } from '../../src/middlewares/authMiddleware'
import { errorHandler } from '../../src/middlewares/errorHandler'
import { usuarioLogado, validar } from '../../src/utils/validar'
import { createEventSchema } from '../../src/validators/event.validator'
import { eventoIdParamSchema } from '../../src/validators/inscricao.validator'
import { registerSchema } from '../../src/validators/userValidator'

const USUARIO_ID = '7b0f3c1e-2d4a-4e8b-9c6d-1a2b3c4d5e6f'

function eventoValido(sobrescrever: Record<string, unknown> = {}) {
  return {
    titulo: 'Encontro de Desenvolvedores',
    descricao: 'Palestras e networking sobre desenvolvimento de software.',
    categoria: 'Tecnologia',
    dataHora: '2099-05-20T19:00:00.000Z',
    local: 'Auditório Central',
    capacidade: 50,
    gratuito: true,
    ...sobrescrever,
  }
}

function criarRequisicao(authorization?: string): Request {
  return { headers: authorization === undefined ? {} : { authorization } } as Request
}

function criarResposta() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  }
  res.status.mockReturnValue(res)
  res.json.mockReturnValue(res)
  return res
}

function capturarErro(acao: () => unknown): unknown {
  try {
    acao()
  } catch (erro) {
    return erro
  }
  throw new Error('A ação deveria ter lançado um erro')
}

function assinarToken(payload: object, opcoes: Pick<jwt.SignOptions, 'expiresIn'> = {}) {
  return jwt.sign(payload, SEGREDO_FICTICIO, { algorithm: 'HS256', expiresIn: '1h', ...opcoes })
}

afterEach(() => {
  jest.restoreAllMocks()
})

describe('Validators (Zod) — schemas de entrada', () => {
  it('1. deve aceitar payload válido de criação de usuário', () => {
    const payload = {
      name: 'Usuária Fictícia',
      email: 'usuaria.ficticia@exemplo.com',
      password: 'senhaFicticia123',
      role: 'participante',
    }

    const resultado = registerSchema.safeParse(payload)

    expect(resultado.success).toBe(true)
    expect(resultado.data).toEqual(payload)
  })

  it('2. deve rejeitar payload de evento sem título', () => {
    const { titulo: _semTitulo, ...semTitulo } = eventoValido()

    const resultado = createEventSchema.safeParse(semTitulo)

    expect(resultado.success).toBe(false)
    const erros = resultado.error!.flatten().fieldErrors
    expect(Object.keys(erros)).toEqual(['titulo'])
    expect(erros.titulo).toHaveLength(1)
  })

  it('3. deve rejeitar payload de evento com capacidade negativa', () => {
    const resultado = createEventSchema.safeParse(eventoValido({ capacidade: -10 }))

    expect(resultado.success).toBe(false)
    const erros = resultado.error!.flatten().fieldErrors
    expect(Object.keys(erros)).toEqual(['capacidade'])
  })

  it('deve tratar a capacidade no limite: rejeitar 0 e aceitar 1', () => {
    const comZero = createEventSchema.safeParse(eventoValido({ capacidade: 0 }))
    const comUm = createEventSchema.safeParse(eventoValido({ capacidade: 1 }))

    expect(comZero.success).toBe(false)
    expect(Object.keys(comZero.error!.flatten().fieldErrors)).toEqual(['capacidade'])
    expect(comUm.success).toBe(true)
    expect(comUm.data?.capacidade).toBe(1)
  })

  it('4. deve rejeitar inscrição sem o ID do evento (parâmetro :id da rota)', () => {
    const semId = eventoIdParamSchema.safeParse({})
    const idInvalido = eventoIdParamSchema.safeParse({ id: 'evento-123' })
    const idValido = eventoIdParamSchema.safeParse({ id: USUARIO_ID })

    expect(semId.success).toBe(false)
    expect(Object.keys(semId.error!.flatten().fieldErrors)).toEqual(['id'])
    expect(idInvalido.success).toBe(false)
    expect(idInvalido.error!.flatten().fieldErrors.id).toEqual([
      'O ID do evento deve ser um UUID válido.',
    ])
    expect(idValido.success).toBe(true)
  })
})

describe('Utilitários de validação — validar() e usuarioLogado()', () => {
  it('5. deve padronizar os erros do Zod em AppError 400 com as mensagens por campo', () => {
    const payloadInvalido = {
      name: 'Usuária Fictícia',
      email: 'email-sem-arroba',
      password: '1234567',
      role: 'participante',
    }

    const erro = capturarErro(() => validar(registerSchema, payloadInvalido))

    expect(erro).toBeInstanceOf(AppError)
    expect(erro).toMatchObject({
      message: 'Erro de validação',
      statusCode: 400,
      issues: {
        email: ['E-mail inválido'],
        password: ['A senha deve ter no mínimo 8 caracteres'],
      },
    })
    expect(Object.keys((erro as AppError).issues!)).toEqual(['email', 'password'])
  })

  it('deve lançar AppError 401 em usuarioLogado() quando req.user não existe', () => {
    const erro = capturarErro(() => usuarioLogado(criarRequisicao()))

    expect(erro).toBeInstanceOf(AppError)
    expect(erro).toMatchObject({ message: 'Utilizador não autenticado', statusCode: 401 })
  })
})

describe('authMiddleware — rotas protegidas', () => {
  it('6. deve retornar 401 quando o header Authorization estiver ausente', () => {
    const next = jest.fn()

    const erro = capturarErro(() => authMiddleware(criarRequisicao(), {} as Response, next))
    const res = criarResposta()
    errorHandler(erro, {} as Request, res as unknown as Response, jest.fn())

    expect(erro).toBeInstanceOf(AppError)
    expect(next).not.toHaveBeenCalled()
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({
      message: 'Token de autenticação ausente',
      issues: undefined,
    })
  })

  it('7. deve retornar 401 quando o token for malformado', () => {
    const next = jest.fn()
    const req = criarRequisicao('Bearer token.malformado')

    const erro = capturarErro(() => authMiddleware(req, {} as Response, next))
    const res = criarResposta()
    errorHandler(erro, {} as Request, res as unknown as Response, jest.fn())

    expect(erro).toBeInstanceOf(AppError)
    expect(next).not.toHaveBeenCalled()
    expect(req.user).toBeUndefined()
    expect(res.status).toHaveBeenCalledWith(401)
    expect(res.json).toHaveBeenCalledWith({
      message: 'Token de autenticação inválido',
      issues: undefined,
    })
  })

  it('8. deve anexar req.user corretamente com token válido', () => {
    const next: NextFunction = jest.fn()
    const req = criarRequisicao(`Bearer ${assinarToken({ id: USUARIO_ID, role: 'organizador' })}`)

    authMiddleware(req, {} as Response, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
    expect(req.user).toMatchObject({ id: USUARIO_ID, role: 'organizador' })
  })
})

describe('optionalAuthMiddleware — autenticação opcional', () => {
  it('deve seguir como visitante, sem lançar 401, quando o token estiver expirado', () => {
    const next = jest.fn()
    const tokenExpirado = assinarToken({ id: USUARIO_ID, role: 'participante' }, { expiresIn: -60 })
    const req = criarRequisicao(`Bearer ${tokenExpirado}`)

    expect(() => optionalAuthMiddleware(req, {} as Response, next)).not.toThrow()
    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
    expect(req.user).toBeUndefined()
  })
})

describe('AppError e errorHandler — padronização das respostas de erro', () => {
  it('9. deve formatar AppError com statusCode e message corretos', () => {
    const erro = new AppError('Evento não encontrado', 404)
    const res = criarResposta()

    errorHandler(erro, {} as Request, res as unknown as Response, jest.fn())

    expect(erro).toBeInstanceOf(Error)
    expect(erro.name).toBe('AppError')
    expect(new AppError('Requisição inválida').statusCode).toBe(400)
    expect(res.status).toHaveBeenCalledTimes(1)
    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ message: 'Evento não encontrado', issues: undefined })
  })

  it('deve responder 422 com "Dados inválidos" e erros por campo para ZodError não tratado', () => {
    const resultado = registerSchema.safeParse({
      name: 'Usuária Fictícia',
      email: 'usuaria.ficticia@exemplo.com',
      password: 'senhaFicticia123',
      role: 'administrador',
    })
    const res = criarResposta()

    expect(resultado.error).toBeInstanceOf(ZodError)
    errorHandler(resultado.error, {} as Request, res as unknown as Response, jest.fn())

    expect(res.status).toHaveBeenCalledWith(422)
    const corpo = res.json.mock.calls[0][0]
    expect(corpo.message).toBe('Dados inválidos')
    expect(Object.keys(corpo.issues)).toEqual(['role'])
  })

  it('10. deve retornar 500 para erro inesperado no errorHandler', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const erroInesperado = new Error('falha interna com detalhes sensíveis')
    const res = criarResposta()

    errorHandler(erroInesperado, {} as Request, res as unknown as Response, jest.fn())

    expect(res.status).toHaveBeenCalledWith(500)
    expect(res.json).toHaveBeenCalledWith({ message: 'Erro interno do servidor', stack: undefined })
    expect(JSON.stringify(res.json.mock.calls[0][0])).not.toContain('detalhes sensíveis')
    expect(consoleError).toHaveBeenCalledWith(erroInesperado)
  })
})
