# VOLTIX Internship Admin Dashboard — Usage Guide

## Getting Started

### 1. Start the Backend Server

```bash
cd backend
node src/server.js
```

The API runs on **http://localhost:4000** by default.

To change the port, create a `.env` file in the `backend` folder:

```
PORT=4000
AUTH_SECRET=your-secret-here
```

### 2. Open the Admin Dashboard

Open `admin-dashboard.html` in your browser.

Log in with the bootstrap admin credentials:

- **Email:** `admin@voltix-eg.com`
- **Password:** `ChangeMe123!`

> **Security:** Change the default admin password after first login by updating `ADMIN_PASSWORD` in `backend/.env` and restarting the server.

---

## Dashboard Sections

### Overview

The **Overview** page shows key program statistics:

- Total Applications
- Pending Applications
- Accepted Interns
- Active Interns
- Completed Interns
- Total Tasks
- Pending Submissions
- Certificate Eligible Interns

These numbers update automatically after actions like approving a submission or creating a task.

---

### Applications

**Purpose:** Review and manage intern applications.

**How to use:**
1. Go to **Applications** in the sidebar.
2. Use the filters to narrow by **Track** or **Status**.
3. Use the search box to find an applicant by name or email.
4. Click **View** to see full application details.
5. Click **Accept** or **Reject** to update the application status.

**Status meanings:**
- `pending` — Awaiting review
- `accepted` — Applicant is now an intern
- `rejected` — Application was not approved

---

### Interns

**Purpose:** Monitor intern progress and certificate eligibility.

**How to use:**
1. Go to **Interns** in the sidebar.
2. Filter by **Track** or **Certificate Status**.
3. Search by intern name or email.
4. Click **View** to see:
   - Personal information
   - Overall completion percentage
   - Completed / remaining / pending / rejected tasks
   - Weekly progress breakdown
   - Certificate eligibility status

---

### Tasks (NEW)

**Purpose:** Create, edit, publish, and delete internship tasks.

#### Viewing Tasks

1. Go to **Tasks** in the sidebar.
2. The table shows all tasks with:
   - Title
   - Track
   - Week
   - Deadline
   - Publication status (Published / Unpublished)
   - Number of submissions
3. Filter by **Track**, **Week**, or **Publication Status**.
4. Search by task title.

#### Creating a Task

1. Click the **Create Task** button.
2. Fill in the form:
   - **Task Title** (required) — e.g. "Build a responsive landing page"
   - **Deadline** (required) — date picker
   - **Track** (required) — select from existing tracks
   - **Week** (required) — appears after selecting a track
   - **Short Description** (required) — one-line summary
   - **Full Instructions** — step-by-step guidance
   - **Requirements** — criteria the intern must meet
   - **Expected Deliverable** — what the intern should submit
   - **Publication Status** — Published or Unpublished
   - **Task Type** — Required or Optional
   - **Attachments** — upload supporting files
3. Click **Create Task**.

#### Editing a Task

1. In the Tasks table, click **Edit** on any task.
2. Modify any field.
3. Click **Save Changes**.

#### Publishing / Unpublishing

1. In the Tasks table, click **Publish** or **Unpublish**.
2. Published tasks are visible to interns.
3. Unpublished tasks are hidden from intern task lists.

#### Deleting a Task

1. In the Tasks table, click **Delete**.
2. Review the confirmation dialog.
3. Click **Delete Task**.

> **Warning:** Deleting a task may affect existing submissions depending on backend rules.

#### Attaching Files

1. When creating or editing a task, scroll to **Attachments**.
2. Click the upload zone or drag and drop files.
3. Supported formats: PDF, ZIP, Images, Docs, etc. (max 50 MB each).
4. Attachments appear in a preview list with file name, size, and type.
5. Click the **X** button to remove an attachment before saving.

> **Note:** File storage is not yet connected to a real provider. Attachments are stored as metadata references in the database. A real storage provider (S3, R2, etc.) can be integrated later via `backend/src/services/storage.js`.

---

### Submissions (NEW)

**Purpose:** Review intern submissions and approve or reject them.

#### Viewing Submissions

1. Go to **Submissions** in the sidebar.
2. The table shows all submissions with:
   - Intern name
   - Track
   - Task title
   - Week
   - Submission date
   - Status
3. Filter by **Track**, **Week**, **Task**, or **Submission Status**.
4. Search by intern name.

#### Reviewing a Submission

1. Click **Review** on any submission.
2. The review modal shows:
   - **Intern:** Name, email, track
   - **Task:** Title, week, requirements
   - **Submission:** GitHub URL, Live Demo URL, Figma URL, uploaded files, intern notes
   - **Previous Review:** If this was previously reviewed
3. Add **Review Notes** (feedback for the intern).
4. Click **Approve** or **Reject**.

#### What happens after review

- **Approve:** The backend marks the task as completed for that intern. Progress percentages, completed counts, and certificate eligibility update automatically.
- **Reject:** The intern can see the rejection and review feedback. The task remains incomplete.

> **Important:** Progress calculations are performed entirely by the backend. The frontend does not calculate completion manually.

---

## Feedback & Notifications

A single, shared notification system (`notifications.js` / `notifications.css`)
is loaded on every page of the application (public site, intern platform and
admin dashboard).

- **Toasts** appear at the **top-right** (full-width centered on mobile) and
  auto-dismiss after a type-aware duration:
  - **Green — Success** (~3.5s): e.g. "Application submitted successfully.", "Task published successfully."
  - **Red — Error** (~5.5s): e.g. "Failed to save task.", "Invalid credentials."
  - **Yellow — Warning** (~5s): e.g. "Your session is about to expire."
  - **Cyan — Information** (~4s): e.g. "Your submission is currently under review."
  - Each toast has a manual close button and respects `prefers-reduced-motion`.
- **Form validation errors** are shown inline next to the relevant field
  (`form__error` spans), never via browser `alert()`.
- **Destructive / irreversible actions** (e.g. *Delete Task*) open a centered
  confirmation modal with a backdrop, focus trap and Escape support via
  `VOLTIX.confirm()`.
- **API errors** are surfaced through the same toast system; raw stack traces
  and internal server details are never exposed to users (the backend sanitizes
  error messages in production).

No browser-native `alert()`, `confirm()` or `prompt()` calls are used for user
feedback anywhere in the application.

---

## Responsive Design

The dashboard works on:

- **Desktop / Laptop:** Full sidebar, multi-column tables
- **Tablet:** Collapsible sidebar, horizontal-scroll tables
- **Mobile:** Hamburger menu, stacked filters, full-width buttons, scrollable tables

---

## Security

All admin actions are protected by the backend:

- Admin endpoints require a valid JWT token.
- Only users with `role: 'admin'` can access admin routes.
- Interns receive `403 Forbidden` if they attempt admin actions.
- Frontend buttons are not a security boundary — the backend is the final authority.

---

## API Endpoints Used

### Tasks
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/tasks` | List tasks |
| GET | `/api/tasks/:id` | Get task details |
| POST | `/api/tasks` | Create task |
| PATCH | `/api/tasks/:id` | Update task |
| DELETE | `/api/tasks/:id` | Delete task |
| PATCH | `/api/tasks/:id/publish` | Publish task |
| PATCH | `/api/tasks/:id/unpublish` | Unpublish task |

### Submissions
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/submissions` | List submissions |
| GET | `/api/submissions/:id` | Get submission details |
| PATCH | `/api/submissions/:id/review` | Approve or reject |

### Supporting
| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/tracks` | List tracks |
| GET | `/api/weeks` | List weeks |
| GET | `/api/admin/stats` | Dashboard statistics |
| GET | `/api/admin/interns` | List interns |
| GET | `/api/admin/interns/:id` | Intern details |
| POST | `/api/auth/login` | Admin login |
| POST | `/api/auth/logout` | Admin logout |

---

## File Upload Implementation

**Status:** Partial — metadata only, no real storage provider connected.

- Files are validated client-side (type, size ≤ 50 MB).
- File metadata (name, size, type, reference) is stored in the task's `file_reference` JSON field.
- No binary files are stored directly in the database.
- No localStorage is used as a database.
- To connect a real storage provider, implement the functions in `backend/src/services/storage.js`.

---

## Tests Performed

### Backend
- ✅ Admin stats endpoint (200, 401, 403)
- ✅ Admin intern listing and detail (200, 404)
- ✅ Task CRUD (create, read, update, delete)
- ✅ Task publish / unpublish
- ✅ Submission listing and filtering
- ✅ Submission review (approve / reject)
- ✅ Permission checks (admin-only endpoints reject interns)
- ✅ 89 submission API tests passed
- ✅ 10 task API tests passed

### Frontend
- ✅ Task table renders with filters and search
- ✅ Create task modal opens and submits
- ✅ Edit task modal pre-fills data
- ✅ Delete confirmation modal works
- ✅ Publish/unpublish updates backend
- ✅ Submission table renders with filters
- ✅ Review modal shows all submission data
- ✅ Approve/reject calls backend review API
- ✅ Toast notifications appear after actions

---

## Remaining Work for Final Integration Phases

1. **Certificate PDF generation** — Not implemented in this phase.
2. **Public certificate verification** — Not implemented in this phase.
3. **Email notifications** — Not implemented in this phase.
4. **Advanced analytics** — Not implemented in this phase.
5. **Deployment configuration** — Not implemented in this phase.
6. **Real file storage provider** — Interface ready in `backend/src/services/storage.js`; needs S3/R2/local implementation.
7. **Intern-facing task dashboard** — Currently a static mock in `tasks.html` / `tasks-data.js`; needs backend API integration.

---

## Troubleshooting

### Server won't start
- Ensure Node.js 22+ is installed.
- Check if port 4000 is already in use.
- Delete `backend/data/voltix.db` to reset the database (will lose data).

### Can't log in
- Default credentials: `admin@voltix-eg.com` / `ChangeMe123!`
- Check browser console for CORS or network errors.
- Ensure the backend server is running.

### Tasks or submissions not loading
- Ensure tracks and weeks are seeded (check server logs).
- Verify the admin is authenticated (token cookie present).

### File uploads not persisting
- File uploads are stored as metadata only in this phase.
- A real storage provider is required for actual file persistence.
