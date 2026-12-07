const { pool, getPrimaryKeyColumn, getTableColumns } = require('../../config/mysql');

async function findUserByEmail(identificador) {
  const [rows] = await pool.execute(
    'SELECT * FROM usuarios WHERE email = ? OR usuario = ? LIMIT 1',
    [identificador, identificador]
  );

  const user = rows[0];
  if (!user) return null;

  const normalizedId = user.id_usuario ?? user.id;
  const normalizedPassword = user.contraseña ?? user.contrasena ?? user.password;

  return {
    ...user,
    id_usuario: normalizedId,
    id: normalizedId,
    granja_id: user.granja_id !== undefined && user.granja_id !== null ? Number(user.granja_id) : null,
    es_superadmin: Boolean(Number(user.es_superadmin || 0)),
    contraseña: normalizedPassword,
    password: normalizedPassword
  };
}

async function updatePassword(userId, hashedContraseña) {
  const pkCol = (await getPrimaryKeyColumn(pool, 'usuarios', ['id_usuario', 'id'])) || 'id_usuario';
  const cols = (await getTableColumns(pool, 'usuarios').catch(() => [])).map((c) => c.COLUMN_NAME);
  const passCol = cols.includes('contraseña')
    ? 'contraseña'
    : cols.includes('password')
      ? 'password'
      : 'contraseña';

  await pool.execute(
    `UPDATE usuarios SET \`${passCol}\` = ? WHERE \`${pkCol}\` = ?`,
    [hashedContraseña, userId]
  );
}

module.exports = {
  findUserByEmail,
  updatePassword
};
