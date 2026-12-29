import express from 'express';
import { userMiddleware, verifyToken } from '../../../core/middlewares/authMiddleware.js';
import { createDisputeByCustomer, getCustomerDisputeById, getCustomerDisputes, getDisputeTimeline, updateDisputeByCustomer } from './dispute.controller.js';
import { multerUpload } from '../../../core/middlewares/multer.js';


const router = express.Router();

router.post('/', verifyToken, userMiddleware, multerUpload([{ name: "filename", maxCount: 1 }]), createDisputeByCustomer);

router.get('/my-disputes', verifyToken, userMiddleware, getCustomerDisputes);

router.get('/my-disputes/:disputeId', verifyToken, userMiddleware, getCustomerDisputeById);

router.put('/my-disputes/:disputeId', verifyToken, userMiddleware, multerUpload([{ name: "filename", maxCount: 1 }]), updateDisputeByCustomer);

router.get('/my-disputes/:disputeId/timeline', verifyToken, userMiddleware, getDisputeTimeline);


export default router;
