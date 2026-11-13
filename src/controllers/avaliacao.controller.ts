import { Request, Response, NextFunction } from 'express';
import { AvaliacaoService } from '../services/avaliacao.service';
import { usuarioLogado, validar } from '../utils/validar';
import { eventoIdParamSchema } from '../validators/inscricao.validator';
import { avaliacaoSchema, avaliacoesQuerySchema } from '../validators/avaliacao.validator';

const service = new AvaliacaoService();

export class AvaliacaoController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      const { page, pageSize } = validar(avaliacoesQuerySchema, req.query);
      res.status(200).json(await service.listar(id, page, pageSize));
    } catch (error) {
      next(error);
    }
  }

  /** 201 na primeira avaliação, 200 quando a pessoa só atualizou a nota/comentário. */
  async upsert(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      const dados = validar(avaliacaoSchema, req.body);
      const { avaliacao, criada } = await service.avaliar(id, usuarioLogado(req), dados);
      res.status(criada ? 201 : 200).json(avaliacao);
    } catch (error) {
      next(error);
    }
  }

  async deleteMine(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(eventoIdParamSchema, req.params);
      await service.excluirMinha(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}
