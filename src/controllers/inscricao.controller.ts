import { Request, Response } from 'express';
import { InscricaoService } from '../services/inscricao.service';
import { registerInscricaoSchema } from '../validators/inscricao.validator';

const inscricaoService = new InscricaoService();

export class InscricaoController {
  async register(req: Request, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      const validationResult = registerInscricaoSchema.safeParse({ id });
      
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: 'Parâmetros inválidos.', 
          issues: validationResult.error.format() 
        });
      }

      // O authMiddleware já garante o 401, mas fazemos um double-check
      const usuarioId = req.user?.id || (req as any).userId;
      if (!usuarioId) {
        return res.status(401).json({ message: 'Utilizador não autenticado.' });
      }

      const inscricao = await inscricaoService.inscrever(validationResult.data.id, usuarioId);

      // 201: Inscrição criada com sucesso
      return res.status(201).json(inscricao);
    } catch (error: any) {
      const status = error.statusCode || 500;
      return res.status(status).json({ message: error.message || 'Erro interno ao realizar inscrição.' });
    }
  }

  async cancel(req: Request, res: Response): Promise<Response> {
    try {
      const { id } = req.params;
      
      // Podemos reutilizar o mesmo schema de validação do POST, pois só valida se o ID é um UUID
      const validationResult = registerInscricaoSchema.safeParse({ id });
      
      if (!validationResult.success) {
        return res.status(400).json({ 
          message: 'Parâmetros inválidos.', 
          issues: validationResult.error.format() 
        });
      }

      // O authMiddleware garante o 401
      const usuarioId = req.user?.id || (req as any).userId;
      if (!usuarioId) {
        return res.status(401).json({ message: 'Utilizador não autenticado.' });
      }

      await inscricaoService.cancelar(validationResult.data.id, usuarioId);

      // 204: Sucesso, sem conteúdo no corpo da resposta
      return res.status(204).send();
    } catch (error: any) {
      const status = error.statusCode || 500;
      return res.status(status).json({ message: error.message || 'Erro interno ao cancelar inscrição.' });
    }
  }
}