import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDrillDto, isBenefit } from './create-drill.dto';

describe('CreateDrillDto PF fields', () => {
  it('isBenefit accepts the PF shape only', () => {
    expect(isBenefit([['pass', 'touch'], 'a', 'b'])).toBe(true);
    expect(isBenefit([[], 'a', 'b'])).toBe(false);
    expect(isBenefit([['pass'], 'a'])).toBe(false);
    expect(isBenefit([['<b>'], 'a', 'b'])).toBe(false);
    expect(isBenefit({ 0: ['pass'], 1: 'a', 2: 'b' })).toBe(false);
  });

  it('accepts the stored PF benefit and a null one', async () => {
    for (const benefit of [[['coord', 'react', 'focus'], 'uz matn', 'ru текст'], null]) {
      const dto = plainToInstance(CreateDrillDto, { titleUz: 'ab', titleRu: 'ab', mediaType: 'ANIMATION', benefit, diagram: 'rondo' });
      expect(await validate(dto)).toEqual([]);
    }
  });

  it('rejects a bad benefit row and an unknown diagram', async () => {
    const dto = plainToInstance(CreateDrillDto, {
      titleUz: 'ab', titleRu: 'ab', mediaType: 'ANIMATION',
      benefit: [['pass'], 'ok'], diagram: 'nope',
    });
    const props = (await validate(dto)).map((e) => e.property);
    expect(props).toEqual(expect.arrayContaining(['benefit', 'diagram']));
  });
});
