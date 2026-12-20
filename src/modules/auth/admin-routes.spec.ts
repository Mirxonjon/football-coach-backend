import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { readdirSync } from 'fs';
import { join } from 'path';
import { ROLES_KEY } from './decorators/roles.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';

// ships as ESM only, jest cannot load it
jest.mock('uuid', () => ({ v4: () => '' }));
// switched off in app.module and behind the schema, so it does not compile
jest.mock('../telegram/telegram.service', () => ({ TelegramService: class {} }));

const SIGN_IN = ['admin/login', 'admin/google'];
const list = (v: unknown) => [v ?? []].flat() as any[];

/** @Roles('ADMIN') alone protects nothing: it only works together with both guards. */
it('every admin or @Roles route asks for a signed-in admin', () => {
  const root = join(__dirname, '..');
  const open: string[] = [];
  let checked = 0;
  for (const file of readdirSync(root, { recursive: true }) as string[]) {
    if (!file.endsWith('.controller.ts')) continue;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    for (const ctrl of Object.values(require(join(root, file))) as any[]) {
      if (typeof ctrl !== 'function' || !Reflect.hasMetadata(PATH_METADATA, ctrl)) continue;
      for (const name of Object.getOwnPropertyNames(ctrl.prototype)) {
        const fn = ctrl.prototype[name];
        if (name === 'constructor' || typeof fn !== 'function' || !Reflect.hasMetadata(PATH_METADATA, fn)) continue;
        const path = `${list(Reflect.getMetadata(PATH_METADATA, ctrl))[0]}/${list(Reflect.getMetadata(PATH_METADATA, fn))[0]}`
          .replace(/\/+/g, '/')
          .replace(/^\/|\/$/g, '');
        const roles = list(Reflect.getMetadata(ROLES_KEY, fn) ?? Reflect.getMetadata(ROLES_KEY, ctrl));
        if (SIGN_IN.includes(path) || (!/^admin(\/|$)/.test(path) && !roles.length)) continue;
        checked++;
        const guards = [...list(Reflect.getMetadata(GUARDS_METADATA, ctrl)), ...list(Reflect.getMetadata(GUARDS_METADATA, fn))];
        const jwt = guards.indexOf(JwtAuthGuard);
        if (jwt < 0 || guards.indexOf(RolesGuard) < jwt || !roles.includes('ADMIN')) open.push(`${file}: ${name} (${path})`);
      }
    }
  }
  expect(open).toEqual([]);
  expect(checked).toBeGreaterThan(60);
});
