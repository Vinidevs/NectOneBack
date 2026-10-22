/**
 * Moldura comum dos e-mails transacionais, para recuperação de senha e
 * confirmação de inscrição saírem com a mesma cara. Cores = tokens `nect-*` do
 * front. Layout em tabela + estilo inline porque cliente de e-mail ignora CSS
 * externo e <style>.
 */

const cores = {
  fundo: '#111014',
  card: '#18171d',
  borda: '#26252c',
  texto: '#fafafc',
  cinza: '#77747f',
  violeta: '#6c4df6',
  coral: '#ff7a3d',
};

export function escapeHtml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface EmailLayoutOptions {
  titulo: string;
  /** HTML já montado (e escapado) do corpo. */
  conteudo: string;
  botao?: { texto: string; href: string };
  rodape?: string;
}

export function emailLayout({ titulo, conteudo, botao, rodape }: EmailLayoutOptions): string {
  const botaoHtml = botao
    ? `<tr><td style="padding-top:28px">
        <a href="${escapeHtml(botao.href)}" style="display:inline-block;padding:14px 28px;border-radius:999px;background:${cores.violeta};background-image:linear-gradient(135deg,${cores.violeta},${cores.coral});color:${cores.texto};font-weight:600;font-size:14px;text-decoration:none">${escapeHtml(botao.texto)}</a>
      </td></tr>`
    : '';

  const rodapeHtml = rodape
    ? `<p style="margin:24px 0 0;font-size:12px;line-height:18px;color:${cores.cinza}">${rodape}</p>`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background:${cores.fundo}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${cores.fundo};padding:32px 16px;font-family:Inter,Segoe UI,Arial,sans-serif">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px">
        <tr><td style="padding:0 4px 20px;font-size:20px;font-weight:800;color:${cores.texto};letter-spacing:-0.3px">
          Nect<span style="color:${cores.violeta}">One</span>
        </td></tr>
        <tr><td style="background:${cores.card};border:1px solid ${cores.borda};border-radius:24px;padding:32px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td>
              <div style="height:4px;width:48px;border-radius:4px;background:${cores.violeta};background-image:linear-gradient(90deg,${cores.violeta},${cores.coral});margin-bottom:20px"></div>
              <h1 style="margin:0 0 12px;font-size:22px;line-height:28px;font-weight:800;color:${cores.texto}">${escapeHtml(titulo)}</h1>
              <div style="font-size:14px;line-height:22px;color:${cores.cinza}">${conteudo}</div>
            </td></tr>
            ${botaoHtml}
          </table>
          ${rodapeHtml}
        </td></tr>
        <tr><td style="padding:20px 4px 0;font-size:12px;color:${cores.cinza}">
          Você recebeu este e-mail porque tem uma conta no NectOne.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/** Linha "rótulo: valor" usada nos blocos de detalhe (ex: dados do evento). */
export function emailDetalhe(rotulo: string, valor: string): string {
  return `<tr>
    <td style="padding:6px 12px 6px 0;font-size:13px;color:${cores.cinza};white-space:nowrap;vertical-align:top">${escapeHtml(rotulo)}</td>
    <td style="padding:6px 0;font-size:13px;color:${cores.texto}">${escapeHtml(valor)}</td>
  </tr>`;
}
