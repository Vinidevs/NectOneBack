import { randomInt } from 'crypto';

// Sem 0/O, 1/I/L: o código também é digitado à mão na portaria.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de ingresso de 8 caracteres (ex: "K7QX2M9P"), que vai no QR Code. */
export function gerarCodigoCheckin(tamanho = 8): string {
  let codigo = '';
  for (let i = 0; i < tamanho; i++) codigo += ALFABETO[randomInt(ALFABETO.length)];
  return codigo;
}

/** Normaliza o que veio do leitor ou do teclado: sem espaços/hífens, maiúsculo. */
export function normalizarCodigoCheckin(valor: string): string {
  return valor.replace(/[\s-]/g, '').toUpperCase();
}
