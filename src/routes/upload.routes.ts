import { Router } from 'express'

import { UploadController } from '../controllers/upload.controller'
import { authMiddleware } from '../middlewares/authMiddleware'
import { organizerMiddleware } from '../middlewares/organizerMiddleware'
import { uploadImageMiddleware } from '../middlewares/uploadImageMiddleware'

const router = Router()
const controller = new UploadController()

// Só organizador cria evento e comunidade, então só ele envia capa.
router.post('/uploads/images', authMiddleware, organizerMiddleware, uploadImageMiddleware, controller.image)

export default router
