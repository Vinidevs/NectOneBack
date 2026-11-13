import { app } from './app'
import { env } from './config/env'
import { iniciarAgendador } from './jobs/agendador'

app.listen(env.PORT, () => {
  console.log(`NectOne API rodando em http://localhost:${env.PORT}`)
  iniciarAgendador()
})
