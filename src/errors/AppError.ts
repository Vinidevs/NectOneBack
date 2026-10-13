export type FieldIssues = Record<string, string[] | undefined>

export class AppError extends Error {
  readonly statusCode: number
  /** Erros por campo, quando a falha vem de validação de payload. */
  readonly issues?: FieldIssues

  constructor(message: string, statusCode = 400, issues?: FieldIssues) {
    super(message)
    this.name = 'AppError'
    this.statusCode = statusCode
    this.issues = issues
  }
}
