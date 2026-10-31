import { ComunidadeRepository } from '../repositories/comunidade.repository';
import { AppError } from '../errors/AppError';
import { serializeEvento } from './event.service';
import { prisma } from '../config/prisma';

const repo = new ComunidadeRepository();

export class ComunidadeService {
  async create(organizadorId: string, data: { nome: string; descricao?: string }) {
    return repo.create({ ...data, organizadorId });
  }

  async getById(id: string, usuarioId?: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);

    const eventos = await repo.findProximosEventos(id);
    const isFollowing = usuarioId ? await repo.isFollowing(id, usuarioId) : false;

    return {
      ...comunidade,
      seguidores: comunidade._count.seguidores,
      _count: undefined,
      isFollowing,
      eventos: eventos.map(serializeEvento),
    };
  }

  async update(id: string, usuarioId: string, data: { nome?: string; descricao?: string }) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId !== usuarioId) throw new AppError('Sem permissão', 403);

    return prisma.comunidade.update({ where: { id }, data });
  }

  async delete(id: string, usuarioId: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId !== usuarioId) throw new AppError('Sem permissão', 403);

    await prisma.comunidade.delete({ where: { id } });
  }

  async follow(id: string, usuarioId: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId === usuarioId) throw new AppError('Você não pode seguir sua própria comunidade', 403);

    const isF = await repo.isFollowing(id, usuarioId);
    if (isF) throw new AppError('Você já segue esta comunidade', 409);

    return repo.follow(id, usuarioId);
  }

  async unfollow(id: string, usuarioId: string) {
    const isF = await repo.isFollowing(id, usuarioId);
    if (!isF) throw new AppError('Você não segue esta comunidade', 404);

    return repo.unfollow(id, usuarioId);
  }

  async listMine(organizadorId: string, page: number, pageSize: number) {
    return repo.findByOrganizadorId(organizadorId, page, pageSize);
  }

  async listFollowing(usuarioId: string, page: number, pageSize: number) {
    return repo.findFollowingByUser(usuarioId, page, pageSize);
  }

  async listSeguidores(id: string, usuarioId: string, page: number, pageSize: number) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId !== usuarioId) throw new AppError('Sem permissão', 403);

    return repo.findSeguidores(id, page, pageSize);
  }
}