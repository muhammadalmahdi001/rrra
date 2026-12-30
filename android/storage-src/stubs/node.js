// server/db.js imports these for its on-disk path only, which the app never uses.
export default {
  dirname: () => '/',
  join: (...parts) => parts.join('/'),
  mkdirSync: () => {},
};
export const fileURLToPath = () => '/db.js';
