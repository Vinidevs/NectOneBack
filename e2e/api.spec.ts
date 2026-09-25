import { test, expect } from '@playwright/test';

test.describe('Testes E2E da API - NectOne', () => {
  test('Deve verificar a rota de saúde da API', async ({ request }) => {
    // Aponta para a rota exata /health definida em statusRoutes.ts
    const response = await request.get('http://localhost:3333/health');
    
    console.log('Status retornado:', response.status());
    
    // Valida se a API responde com sucesso (código 200 OK)
    expect(response.ok()).toBeTruthy();
  });
});