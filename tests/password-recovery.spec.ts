import request from 'supertest';
import { app } from '../src/app';
import { prisma } from '../src/config/prisma';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import * as mailerConfig from '../src/config/mailer';
import { describe, it, expect, beforeEach, afterAll, jest } from '@jest/globals';

jest.spyOn(mailerConfig, 'sendMail').mockResolvedValue({
  accepted: ['mocked@email.com'],
  rejected: [],
  response: '250 OK',
} as any);

describe('Auth - Forgot & Reset Password', () => {
  const testUserEmail = 'user@test.com';
  let userId: string;

  beforeEach(async () => {
    // Só o usuário deste teste: o banco é o mesmo do desenvolvimento, e apagar
    // todos os usuários levava junto as contas do seed.
    await prisma.user.deleteMany({ where: { email: testUserEmail } });
    jest.clearAllMocks();

    const hashedPassword = await bcrypt.hash('oldpassword123', 10);
    const user = await prisma.user.create({
      data: {
        name: 'Test User',
        email: testUserEmail,
        password: hashedPassword,
        role: 'USER',
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: testUserEmail } });
    await prisma.$disconnect();
  });

  describe('POST /auth/forgot-password', () => {
    it('com e-mail existente → 200 (token temporário gerado, e-mail "enviado")', async () => {
      const response = await request(app)
        .post('/auth/forgot-password')
        .send({ email: testUserEmail });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message');
      expect(mailerConfig.sendMail).toHaveBeenCalledTimes(1);

      const updatedUser = await prisma.user.findUnique({ where: { id: userId } });
      expect(updatedUser?.resetPasswordTokenHash).not.toBeNull();
      expect(updatedUser?.resetPasswordExpiresAt).not.toBeNull();
    });

    it('com e-mail inexistente → 200 (resposta genérica, proteção de enumeração)', async () => {
      const response = await request(app)
        .post('/auth/forgot-password')
        .send({ email: 'naoexiste@test.com' });

      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('message');
      expect(mailerConfig.sendMail).not.toHaveBeenCalled();
    });

    it('com e-mail em formato inválido → 400/422', async () => {
      const response = await request(app)
        .post('/auth/forgot-password')
        .send({ email: 'invalid-email-format' });

      expect([400, 422]).toContain(response.status);
    });
  });

  describe('POST /auth/reset-password', () => {
    it('com token válido → 200 + senha atualizada no banco', async () => {
      const plainToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(plainToken).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await prisma.user.update({
        where: { id: userId },
        data: { resetPasswordTokenHash: tokenHash, resetPasswordExpiresAt: expiresAt },
      });

      const response = await request(app)
        .post('/auth/reset-password')
        .send({ token: plainToken, password: 'newvalidpassword123' });

      expect(response.status).toBe(200);
      expect(response.body.message).toMatch(/redefinida/i);

      const userAfter = await prisma.user.findUnique({ where: { id: userId } });
      expect(userAfter?.resetPasswordTokenHash).toBeNull();
      expect(userAfter?.resetPasswordExpiresAt).toBeNull();
      expect(await bcrypt.compare('newvalidpassword123', userAfter!.password)).toBe(true);
    });

    it('com token inválido/inexistente → 400/401', async () => {
      const response = await request(app)
        .post('/auth/reset-password')
        .send({ token: 'token-falso', password: 'newvalidpassword123' });

      expect([400, 401]).toContain(response.status);
    });

    it('com token expirado → 400/401', async () => {
      const plainToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(plainToken).digest('hex');

      await prisma.user.update({
        where: { id: userId },
        data: { resetPasswordTokenHash: tokenHash, resetPasswordExpiresAt: new Date(Date.now() - 60000) },
      });

      const response = await request(app)
        .post('/auth/reset-password')
        .send({ token: plainToken, password: 'newvalidpassword123' });

      expect([400, 401]).toContain(response.status);
    });

    it('com token já usado → 400/401 (invalidado no primeiro uso)', async () => {
      const plainToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(plainToken).digest('hex');

      await prisma.user.update({
        where: { id: userId },
        data: { resetPasswordTokenHash: tokenHash, resetPasswordExpiresAt: new Date(Date.now() + 3600000) },
      });

      await request(app).post('/auth/reset-password').send({ token: plainToken, password: 'firstpass123' });

      const secondAttempt = await request(app)
        .post('/auth/reset-password')
        .send({ token: plainToken, password: 'secondpass123' });

      expect([400, 401]).toContain(secondAttempt.status);
    });

    it('com senha nova inválida/curta → 400/422', async () => {
      const plainToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(plainToken).digest('hex');
      await prisma.user.update({
        where: { id: userId },
        data: { resetPasswordTokenHash: tokenHash, resetPasswordExpiresAt: new Date(Date.now() + 3600000) },
      });

      const response = await request(app)
        .post('/auth/reset-password')
        .send({ token: plainToken, password: '123' });

      expect([400, 422]).toContain(response.status);
    });
  });
});