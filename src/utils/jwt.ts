import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';

export interface JwtPayload {
  id: string;
  role: string;
}

export function generateToken(payload: JwtPayload): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  };

  return jwt.sign(payload, env.JWT_SECRET as jwt.Secret, options);
}

export function verifyToken(token: string): JwtPayload {
  // Algoritmo fixo: não aceita token com outro alg no cabeçalho.
  return jwt.verify(token, env.JWT_SECRET as jwt.Secret, { algorithms: ['HS256'] }) as JwtPayload;
}