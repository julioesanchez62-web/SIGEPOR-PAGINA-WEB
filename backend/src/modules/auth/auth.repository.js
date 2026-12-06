const { pool } = require('../../config/mysql');

async function findUserByEmail(identificador) {
  const [rows] = await pool.execute(
    'SELECT * FROM usuarios WHERE email = ? OR usuario = ? LIMIT 1',
    [identificador, identificador]
  );

  const user = rows[0];
  if (!user) return null;

  const normalizedId = user.id_usuario ?? user.id;
  return {
    ...user,
    id_usuario: normalizedId,
    id: normalizedId
  };
}

async function updatePassword(id_usuario, hashedContraseña) {
  try {
    await pool.execute(
      'UPDATE usuarios SET contraseña = ? WHERE id_usuario = ?',
      [hashedContraseña, id_usuario]
    );
  } catch (err) {
    if (err.code === 'ER_BAD_FIELD_ERROR') {
      await pool.execute(
        'UPDATE usuarios SET contraseña = ? WHERE id = ?',
        [hashedContraseña, id_usuario]
      );
      return;
    }
    throw err;
  }
}

module.exports = {
  findUserByEmail,
  updatePassword
};
