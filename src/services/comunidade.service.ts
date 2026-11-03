import { ComunidadeRepository } from '../repositories/comunidade.repository';
import { AppError } from '../errors/AppError';
import { serializeEvento } from './event.service';

const repo = new ComunidadeRepository();

export interface ComunidadeDTO {
  nome: string;
  descricao: string;
  imagem?: string | null;
}

/** Troca o `_count` do Prisma por `seguidores` (número), o shape que o front lê. */
function comContagem<T extends { _count: { seguidores: number } }>({ _count, ...comunidade }: T) {
  return { ...comunidade, seguidores: _count.seguidores };
}

export class ComunidadeService {
  async create(organizadorId: string, data: ComunidadeDTO) {
    return repo.create({ ...data, organizadorId });
  }

  async list(page: number, pageSize: number, search?: string, usuarioId?: string) {
    const result = await repo.findAll(page, pageSize, search, usuarioId);
    return {
      ...result,
      data: result.data.map(({ seguidores: vinculo, ...comunidade }) => ({
        ...comContagem(comunidade),
        isFollowing: vinculo.length > 0,
      })),
    };
  }

  async getById(id: string, usuarioId?: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);

    const [eventos, isFollowing] = await Promise.all([
      repo.findProximosEventos(id),
      usuarioId ? repo.isFollowing(id, usuarioId) : false,
    ]);

    return {
      ...comContagem(comunidade),
      isFollowing,
      eventos: eventos.map(serializeEvento),
    };
  }

  async update(id: string, usuarioId: string, data: Partial<ComunidadeDTO>) {
    await this.findOwned(id, usuarioId);
    return repo.update(id, data);
  }

  async delete(id: string, usuarioId: string) {
    await this.findOwned(id, usuarioId);
    await repo.delete(id);
  }

  async follow(id: string, usuarioId: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId === usuarioId) {
      throw new AppError('Você não pode seguir sua própria comunidade', 403);
    }
    if (await repo.isFollowing(id, usuarioId)) {
      throw new AppError('Você já segue esta comunidade', 409);
    }

    return repo.follow(id, usuarioId);
  }

  async unfollow(id: string, usuarioId: string) {
    if (!(await repo.isFollowing(id, usuarioId))) {
      throw new AppError('Você não segue esta comunidade', 404);
    }
    await repo.unfollow(id, usuarioId);
  }

  async listMine(organizadorId: string, page: number, pageSize: number) {
    const result = await repo.findByOrganizadorId(organizadorId, page, pageSize);
    return { ...result, data: result.data.map(comContagem) };
  }

  async listFollowing(usuarioId: string, page: number, pageSize: number) {
    const result = await repo.findFollowingByUser(usuarioId, page, pageSize);
    return {
      ...result,
      data: result.data.map((c) => ({ ...comContagem(c), isFollowing: true })),
    };
  }

  async listSeguidores(id: string, usuarioId: string, page: number, pageSize: number) {
    await this.findOwned(id, usuarioId);
    return repo.findSeguidores(id, page, pageSize);
  }

  private async findOwned(id: string, usuarioId: string) {
    const comunidade = await repo.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada', 404);
    if (comunidade.organizadorId !== usuarioId) {
      throw new AppError('Você não é o organizador desta comunidade', 403);
    }
    return comunidade;
  }
}
