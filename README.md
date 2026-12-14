# MCA EduVault — Kongu Engineering College MCA Academic Portal

A starter full-stack academic portal with four roles:
- Student
- Subject Staff
- Scrutinize (reviewer)
- HOD (final approval)

## Workflow
Staff uploads study material, question paper, answer paper, or marks → Scrutinize reviews/rejects/forwards → HOD approves/rejects → Students can see only published/approved content.

## Stack
Frontend: React + Vite + TypeScript + Tailwind CSS
Backend: Node.js + Express + MongoDB + JWT + Multer

## Access Links (Localhost & Network)
- **Frontend Portal**: [http://localhost:5173](http://localhost:5173)
- **Backend API Health**: [http://localhost:5000/api/health](http://localhost:5000/api/health)
- **Share on Same Wi-Fi / LAN**: `http://<your-local-ip>:5173` (Vite runs with `--host` and automatically connects to `<your-local-ip>:5000/api`)

## Run locally
Requirements: Node.js 20+, MongoDB Atlas or local MongoDB.

### Quick start on Windows
1. Configure `backend/.env` with a reachable MongoDB connection and the required secrets.
2. Double-click `start-eduvault.bat` in the project folder.
3. The script starts the backend first, waits for it to listen, then starts the frontend and opens `http://localhost:5173`.

Keep both terminal windows open while using the portal. If MongoDB or the backend cannot start, the launcher reports that startup did not complete; check the backend terminal for the cause.

### Manual start
### Backend
1. Open `backend`.
2. Copy `.env.example` to `.env` and set `MONGO_URI`, `JWT_SECRET`, and the single authorized `HOD_EMAIL`.
3. Run:
   ```bash
   npm install
   npm run dev
   ```
   Backend runs on `http://localhost:5000`.

### Frontend
1. Open `frontend`.
2. Run:
   ```bash
   npm install
   npm run dev
   ```
3. Open the Vite URL.

## Demo account setup
Staff and Scrutinize users register themselves from the sign-in page, just like Students. Choose a role during registration; Scrutinize registrations must include a subject, and only one Scrutinize account can use each subject. Register or sign in with the configured `HOD_EMAIL` for HOD/Admin access. The HOD can review Scrutinize accounts and their subject assignments from **Users & Subjects**. Existing accounts are not deleted.

The sign-in page offers **Faculty Login** (Staff and HOD/Admin), **Student Login**, and **Scrutinize Login**.

## Important production TODO
- Add email ownership verification and secure password delivery/reset before production deployment.
- Configure Cloud storage (Cloudinary/S3) instead of local `uploads/`.
- Add file scanning, audit logs, email notifications, and rate limiting.
- Marks data is sensitive: add verified student identity/roll number mapping and ensure API checks ownership.
- Do not use an unverified HOD email configuration in production.
- Upload authentic KEC logo, MCA department photo and faculty images to `frontend/public/assets/` and replace placeholder SVGs.

## Branding
The portal uses a KEC-inspired navy/teal academic palette and a replaceable emblem/banner. Official image assets are not bundled; replace the placeholders with images approved for use by your department.
