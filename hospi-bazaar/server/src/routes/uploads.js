'use strict';

const express = require('express');
const multer = require('multer');
const config = require('../config');
const storage = require('../services/storage');
const { canView } = require('../services/fileAccess');
const { pool } = require('../db');
const { ApiError, asyncHandler } = require('../utils/errors');
const { authenticate } = require('../middleware/auth');
const { guardSupplierBusiness } = require('../middleware/guards');

const router = express.Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 1 },
});

const MAX_SERVICE_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_SERVICE_VIDEO_BYTES = 25 * 1024 * 1024;
const readServiceMedia = multer({
  storage: multer.memoryStorage(),
  // The multipart parser emits its limit event at the limit itself.
  limits: { fileSize: MAX_SERVICE_VIDEO_BYTES + 1, files: 1, fields: 0 },
}).single('file');

const readFile = (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, `The file is larger than ${config.maxUploadMb} MB`));
    if (err) return next(new ApiError(400, 'Upload failed'));
    next();
  });
};

async function store(req, res, { owner, visibility, hospitalEvidenceFor = null }) {
  const f = req.file;
  if (!f) throw new ApiError(400, 'Choose a file to upload');
  if (!storage.isAllowed(f.mimetype)) throw new ApiError(415, 'Upload a PDF, JPG, PNG or WebP file');
  if (!storage.matchesMime(f.buffer, f.mimetype)) {
    throw new ApiError(415, 'File content does not match the declared file type. Upload a valid PDF, JPG, PNG or WebP file.');
  }
  const saved = await storage.save(f.buffer, f.mimetype, visibility);
  await pool.query(
    `INSERT INTO uploaded_files (uploaded_by, original_name, stored_name, mime_type, size_bytes, visibility, hospital_evidence_for)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [owner, f.originalname.slice(0, 255), saved.storedName, f.mimetype, f.size, visibility, hospitalEvidenceFor]
  );
  res.status(201).json({ url: saved.url, name: f.originalname });
}

// POST /api/uploads?visibility=public|private  (multipart, field "file")  ->  { url, name }
// Private is the default. Public is for product photos and brochures, so only suppliers and admins may use it.
router.post('/', authenticate, (req, res, next) => {
  if (req.query.visibility === 'public') return guardSupplierBusiness(req, res, next);
  next();
}, readFile, asyncHandler(async (req, res) => {
  const visibility = req.query.visibility === 'public' ? 'public' : 'private';
  if (visibility === 'public' && req.user.type === 'hospital_user') throw new ApiError(403, 'Not allowed');
  const evidence = req.query.purpose === 'hospital-verification';
  if (evidence && (visibility !== 'private' || req.user.type !== 'hospital_user' || !req.user.hospitalId ||
    !['hospital_admin','purchase_manager'].includes(req.user.hospitalRole))) throw new ApiError(403, 'Not allowed');
  await store(req, res, { owner: req.user.id, visibility, hospitalEvidenceFor: evidence ? req.user.hospitalId : null });
}));

router.post('/service-media', authenticate, (req, res, next) => {
  if (req.user.type !== 'hospital_user' || !req.user.hospitalId) return next(new ApiError(403, 'Only hospitals can upload service media'));
  readServiceMedia(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'Service videos must be 25 MB or smaller'));
    if (err) return next(new ApiError(400, 'Upload one service file at a time'));
    next();
  });
}, asyncHandler(async (req, res) => {
  const f = req.file;
  if (!f || !f.size) throw new ApiError(400, 'Choose a photo or a video');
  if (!storage.SERVICE_MEDIA[f.mimetype] || storage.detectMime(f.buffer) !== f.mimetype) {
    throw new ApiError(415, 'Choose a valid JPG, PNG, WebP or MP4 file');
  }
  if (f.mimetype === 'video/mp4') {
    if (f.size > MAX_SERVICE_VIDEO_BYTES) throw new ApiError(413, 'Service videos must be 25 MB or smaller');
  } else if (f.size > MAX_SERVICE_PHOTO_BYTES) {
    throw new ApiError(413, 'Service photos must be 10 MB or smaller');
  }
  const saved = await storage.save(f.buffer, f.mimetype, 'private', { serviceMedia: true });
  await pool.query(
    `INSERT INTO uploaded_files (uploaded_by, original_name, stored_name, mime_type, size_bytes, visibility, service_media_for)
     VALUES (?, ?, ?, ?, ?, 'private', ?)`,
    [req.user.id, f.originalname.slice(0, 255), saved.storedName, f.mimetype, f.size, req.user.hospitalId]
  );
  res.status(201).json({ url: saved.url, name: f.originalname });
}));

// POST /api/uploads/registration  (no sign-in: a supplier attaches documents while registering)
// The file is private and has no owner until the new account claims it. Rate limited in app.js.
router.post('/registration', readFile, asyncHandler(async (req, res) => {
  await store(req, res, { owner: null, visibility: 'private' });
}));

// GET /api/uploads/link/:name -> { url }  A short-lived link, only if this user may open the file.
router.get('/link/:name', authenticate, asyncHandler(async (req, res) => {
  const name = req.params.name;
  if (!storage.isValidName(name)) throw new ApiError(404, 'File not found');
  const [[file]] = await pool.query(`SELECT stored_name, uploaded_by, visibility, hospital_evidence_for, service_media_for FROM uploaded_files WHERE stored_name = ?`, [name]);
  if (!file) throw new ApiError(404, 'File not found');
  if (!(await canView(req.user, file))) throw new ApiError(403, 'You do not have access to this file');
  res.json({ url: file.visibility === 'public' ? `/uploads/${name}` : storage.signedPath(name) });
}));

module.exports = router;
