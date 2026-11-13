import { Request, Response, NextFunction } from 'express';
import { NotificacaoService } from '../services/notificacao.service';
import { usuarioLogado, validar } from '../utils/validar';
import {
  listarNotificacoesQuerySchema,
  notificacaoIdParamSchema,
} from '../validators/notificacao.validator';

const service = new NotificacaoService();

export class NotificacaoController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { page, pageSize, naoLidas } = validar(listarNotificacoesQuerySchema, req.query);
      res.status(200).json(await service.listar(usuarioLogado(req), page, pageSize, naoLidas));
    } catch (error) {
      next(error);
    }
  }

  async unreadCount(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await service.contarNaoLidas(usuarioLogado(req)));
    } catch (error) {
      next(error);
    }
  }

  async read(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(notificacaoIdParamSchema, req.params);
      res.status(200).json(await service.marcarLida(id, usuarioLogado(req)));
    } catch (error) {
      next(error);
    }
  }

  async readAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await service.marcarTodasLidas(usuarioLogado(req)));
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = validar(notificacaoIdParamSchema, req.params);
      await service.excluir(id, usuarioLogado(req));
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  }
}
