import { env } from '../config/env';
import { AgendadorService } from '../services/agendador.service';

/**
 * Agendador simples em memória: roda as tarefas de notificação a cada
 * JOBS_INTERVAL_MINUTES. Basta para uma instância única da API; com várias
 * réplicas, as colunas de controle (lembreteEnviadoEm...) evitam aviso
 * duplicado na maior parte dos casos, mas o ideal seria um cron externo.
 */
export function iniciarAgendador() {
  const minutos = env.JOBS_INTERVAL_MINUTES;
  if (env.NODE_ENV === 'test' || minutos <= 0) return () => {};

  const service = new AgendadorService();
  let rodando = false;

  const rodada = async () => {
    // Uma rodada lenta (SMTP demorando) não pode se sobrepor à próxima.
    if (rodando) return;
    rodando = true;
    try {
      const { lembretes, avaliacoes } = await service.executar();
      if (lembretes || avaliacoes) {
        console.log(`[agendador] ${lembretes} lembrete(s) e ${avaliacoes} pedido(s) de avaliação enviados`);
      }
    } catch (error) {
      console.error('[agendador] Falha na rodada:', error);
    } finally {
      rodando = false;
    }
  };

  // Primeira rodada logo depois da subida, sem atrasar o listen.
  const inicial = setTimeout(rodada, 10_000);
  const intervalo = setInterval(rodada, minutos * 60 * 1000);
  inicial.unref();
  intervalo.unref();

  return () => {
    clearTimeout(inicial);
    clearInterval(intervalo);
  };
}
