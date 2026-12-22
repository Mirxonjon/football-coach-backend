import { ConflictException } from '@nestjs/common';

/** Refuses to delete something other records point to, and says what they are. */
export function refuseIfUsed(uses: Record<string, number>) {
  const list = Object.entries(uses).filter(([, n]) => n > 0).map(([name, n]) => `${n} ta ${name}`);
  if (list.length) throw new ConflictException(`O'chirib bo'lmaydi, ishlatilmoqda: ${list.join(', ')}`);
}
