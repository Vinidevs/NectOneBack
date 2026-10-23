import { ComunidadeRepository } from '../repositories/comunidade.repository';
import { prisma } from '../config/prisma';
import { AppError } from '../errors/AppError'; // Ajusta o caminho conforme o teu projeto

export class ComunidadeService {
  private comunidadeRepository = new ComunidadeRepository();

  async create(data: { nome: string; descricao: string; imagem?: string }, usuarioId: string) {
    const usuario = await prisma.user.findUnique({ where: { id: usuarioId } });
    
    // Regra: Apenas organizadores podem criar comunidades
    if (!usuario || usuario.role !== 'ORGANIZADOR') { // Ajusta se a tua role for diferente (ex: 'ORGANIZER')
      throw new AppError('Apenas organizadores podem criar comunidades.', 403);
    }

    return await this.comunidadeRepository.create({
      ...data,
      organizadorId: usuarioId,
    });
  }

  async seguir(comunidadeId: string, usuarioId: string) {
    const comunidade = await this.comunidadeRepository.findById(comunidadeId);

    if (!comunidade) {
      throw new AppError('Comunidade não encontrada.', 404);
    }

    // Regra: O dono não segue a própria comunidade
    if (comunidade.organizadorId === usuarioId) {
      throw new AppError('O organizador não pode seguir a própria comunidade.', 403);
    }

    // Regra: Não permitir seguir duas vezes
    const jaSegue = await this.comunidadeRepository.findSeguidor(comunidadeId, usuarioId);
    if (jaSegue) {
      throw new AppError('Já segues esta comunidade.', 409);
    }

    return await this.comunidadeRepository.addSeguidor(comunidadeId, usuarioId);
  }

  async update(id: string, data: Partial<{ nome: string; descricao: string; imagem: string }>) {
    const comunidade = await this.comunidadeRepository.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada.', 404);
    
    return await this.comunidadeRepository.update(id, data);
  }

  async delete(id: string) {
    const comunidade = await this.comunidadeRepository.findById(id);
    if (!comunidade) throw new AppError('Comunidade não encontrada.', 404);
    
    await this.comunidadeRepository.delete(id);
  }

  async listAll(page: number, pageSize: number, search?: string, usuarioId?: string) {
    const skip = (page - 1) * pageSize;
    const take = pageSize;

    const { comunidades, total } = await this.comunidadeRepository.findAllPaginated(
      skip, take, search, usuarioId
    );

    const totalPages = Math.ceil(total / pageSize);

    const items = comunidades.map((comunidade: any) => ({
      id: comunidade.id,
      nome: comunidade.nome,
      descricao: comunidade.descricao,
      imagem: comunidade.imagem,
      organizadorId: comunidade.organizadorId,
      createdAt: comunidade.createdAt,
      updatedAt: comunidade.updatedAt,
      totalSeguidores: comunidade._count.seguidores,
      isFollowing: usuarioId ? comunidade.seguidores.length > 0 : false,
    }));

    return {
      items,
      page,
      pageSize,
      total,
      totalPages,
    };
  }
}