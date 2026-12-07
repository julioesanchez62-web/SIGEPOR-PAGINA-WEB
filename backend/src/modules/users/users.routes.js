const express = require('express');
const usersController = require('./users.controller');
const userValidator = require('./users.validator');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

const router = express.Router();

// Middleware condicional: si viene Authorization header en POST /users, validar JWT y tenantGuard (402 si vencida)
function optionalAuthForUserCreate(req, res, next) {
  const authHeader = req.headers['authorization'] || req.headers['x-access-token'];
  if (authHeader) {
    return verifyToken(req, res, next);
  }
  return next();
}

router.post('/login', usersController.login);

router.post(
  '/',
  optionalAuthForUserCreate,
  userValidator.validateCreateUser,
  usersController.createUser
);

router.get('/', verifyToken, requireRole(['Administrador']), usersController.getUsers);
router.get('/:id', verifyToken, requireRole(['Administrador']), usersController.getUserById);
router.put('/:id', verifyToken, requireRole(['Administrador']), usersController.updateUser);
router.patch('/:id', verifyToken, requireRole(['Administrador']), usersController.patchUser);
router.delete('/:id', verifyToken, requireRole(['Administrador']), usersController.deleteUser);

module.exports = router;
