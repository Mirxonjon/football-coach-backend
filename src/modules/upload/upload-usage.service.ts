import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** Finds the records that show or open a stored file. */
@Injectable()
export class UploadUsageService {
  constructor(private readonly prisma: PrismaService) {}

  async find(key: string): Promise<{ used: { where: string; title: string }[] }> {
    const has = { contains: key };
    const p = this.prisma;
    const title = { titleUz: true };
    const [books, lessonBlocks, masterclassBlocks, drills, ages, trainings, masterclasses, users] = await Promise.all([
      p.book.findMany({ where: { OR: [{ fileUrl: has }, { altFileUrl: has }, { fileUrlUz: has }, { fileUrlRu: has }, { tacticHintImg: has }, { coverImageUrl: has }] }, select: title, take: 5 }),
      p.lessonBlock.findMany({ where: { OR: [{ contentUz: has }, { contentRu: has }] }, select: { lesson: { select: title } }, take: 5 }),
      p.masterclassBlock.findMany({ where: { OR: [{ contentUz: has }, { contentRu: has }] }, select: { masterclass: { select: title } }, take: 5 }),
      p.drill.findMany({ where: { OR: [{ videoUrl: has }, { thumbnailUrl: has }] }, select: title, take: 5 }),
      p.ageCategory.findMany({ where: { iconUrl: has }, select: title, take: 5 }),
      p.trainingCategory.findMany({ where: { imageUrl: has }, select: title, take: 5 }),
      p.masterclassCategory.findMany({ where: { imageUrl: has }, select: title, take: 5 }),
      p.user.findMany({ where: { avatarUrl: has }, select: { id: true }, take: 5 }),
    ]);
    const list = (where: string, titles: string[]) => titles.map((t) => ({ where, title: t }));
    return {
      used: [
        ...list('Kitob', books.map((x) => x.titleUz)),
        ...list('Dars', lessonBlocks.map((x) => x.lesson.titleUz)),
        ...list('Masterklass', masterclassBlocks.map((x) => x.masterclass.titleUz)),
        ...list('Mashq', drills.map((x) => x.titleUz)),
        ...list('Yosh toifasi', ages.map((x) => x.titleUz)),
        ...list('Dars kategoriyasi', trainings.map((x) => x.titleUz)),
        ...list('Masterklass kategoriyasi', masterclasses.map((x) => x.titleUz)),
        ...list('Profil rasmi', users.map((x) => `ID ${x.id}`)),
      ],
    };
  }
}
