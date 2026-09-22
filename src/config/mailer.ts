export async function sendMail(options: { to: string; subject: string; html: string }) {
  console.log('\n========== [SIMULAÇÃO DE E-MAIL NO TERMINAL] ==========');
  console.log(`Destinatário (To): ${options.to}`);
  console.log(`Assunto (Subject): ${options.subject}`);
  console.log(`Conteúdo / Link:\n${options.html}`);
  console.log('=======================================================\n');

  return {
    accepted: [options.to],
    rejected: [],
    response: '250 Simulated OK',
  };
}