import { Transform } from 'class-transformer';

/**
 * Boolean query flag read from the raw string: `@Type(() => Boolean)` and implicit conversion
 * both turn 'false' into true, so `?isFree=false` used to mean "free only".
 */
export const QueryBool = () =>
  Transform(({ obj, key }) => {
    const raw = obj[key];
    if (raw === true || raw === 'true' || raw === '1') return true;
    if (raw === false || raw === 'false' || raw === '0') return false;
    return undefined;
  });
