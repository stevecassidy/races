# Cabici Race Manager - React Rewrite Context

**Project:** React 18 rewrite of Angular 8 race management application  
**Original Repo:** stevecassidy/cabici-raceday  
**New Repo:** stevecassidy/cabici-raceday-react  
**Planning Date:** January 29, 2026

## Executive Summary

Migrating a legacy Angular 8 race management web application to React 18. The application is in regular production use and manages race entries, rider information, and results for cycling races. Backend API remains unchanged (separate repository).

**Key Decisions:**

- **Framework:** React 18 + TypeScript
- **Build Tool:** Vite
- **UI Library:** Material-UI (MUI)
- **State Management:** React Context API
- **Testing:** Vitest + React Testing Library
- **Auth:** Keep existing token-based auth (OIDC deferred to Phase 3)

**Project Scope:**

- 12 components to port
- 6 services with ~830 LOC business logic
- Moderate complexity CRUD application
- Offline support via localStorage
- Estimated: 5-7 weeks solo development

---

## Tech Stack

### Frontend

- **React:** 18.x
- **TypeScript:** 5.x
- **Build:** Vite
- **Router:** React Router v6
- **UI:** Material-UI (MUI)
- **Forms:** React Hook Form
- **HTTP Client:** Fetch API or Axios
- **State:** React Context API
- **Testing:** Vitest + React Testing Library
- **Error Tracking:** Sentry

### Backend (Unchanged)

- Separate Python/Django API
- Token-based authentication
- RESTful endpoints

---

## API Contract

### Base URLs by Environment

```typescript
development: 'http://localhost:8000'
staging: 'https://test.cabici.net'
production: 'https://cabici.net'
```

### Authentication

- **Method:** Token-based (Bearer token in Authorization header)
- **Storage:** localStorage as JSON User object
- **Token Format:** `Token <token-value>`

### Endpoints

| Endpoint                                  | Method | Purpose                | Auth | Notes                             |
| ----------------------------------------- | ------ | ---------------------- | ---- | --------------------------------- |
| `/api/token-auth/`                        | POST   | Login                  | No   | Body: `{email, password}`         |
| `/api/races/?club=<slug>`                 | GET    | Get races for club     | Yes  | Returns array of Race objects     |
| `/api/riders/`                            | GET    | Get all riders         | Yes  | Full list                         |
| `/api/riders/modified/?since=<timestamp>` | GET    | Get modified riders    | Yes  | Paginated with `next` link        |
| `/api/clubs/`                             | GET    | Get all clubs          | Yes  | Returns Club array                |
| `/api/raceresults/?race=<id>`             | GET    | Download race entries  | Yes  | Returns entries for specific race |
| `/api/raceresults/`                       | POST   | Upload entries/results | Yes  | Includes new riders + entries     |

### Authentication Flow

```
1. POST /api/token-auth/ with {email, password}
2. Receive User object: {token, first_name, last_name, email, club, official}
3. Store entire User object in localStorage['user']
4. Add header to all requests: Authorization: Token <token>
```

**No token refresh implemented** - tokens assumed valid indefinitely.

---

## Data Models

### User

```typescript
interface User {
  token: string // Auth token
  first_name: string
  last_name: string
  email: string
  club: string // User's primary club
  official: boolean // Can manage races
}
```

### Rider

```typescript
interface Rider {
  id?: string // Server ID or "ID<random>" for new riders
  first_name?: string
  last_name?: string
  club?: string
  clubslug?: string // Club identifier (e.g., "ABC")
  licenceno: string // Cycling license number
  classification: string // Rider category (default: 'unknown')
  member_category?: string // Member type (must be 'race' for racing)
  member_date: string // ISO date - membership expiry (NOT issue date)
  verifiedMemberDate?: string // Local override when membership verified at race
  grades: { [clubslug: string]: string } // Grade per club mapping
  gender?: string
  emergencyphone?: string
  emergencyname?: string
  dob: string // Date of birth (ISO)
  phone: string
  email: string
}

// Helper functions implemented in src/utils/membershipUtils.ts:
// isCurrentMember(rider: Rider, today?: Date): boolean - checks member_category === 'race' AND effective date >= today
// needsMembershipVerification(rider: Rider): boolean - returns !isCurrentMember()
// getMembershipStatus(rider: Rider): string - returns "Current" or "Not Current"
// isValidMemberDate(dateString: string): boolean - validates YYYY-MM-DD format, >= today
// getEffectiveMemberDate(rider: Rider): string - returns verifiedMemberDate || member_date
// formatDateToString(date: Date): string - formats Date to YYYY-MM-DD
```

### Race

```typescript
interface Race {
  id: number
  url: string
  club: {
    name: string
    id: number
    slug: string
  }
  location: {
    id: number
    name: string
    shortname: string
    location: string
  }
  title: string
  date: string // ISO date
  signontime: string // Time string
  starttime: string // Time string
  website: string
  status: string // "draft", "published", etc.
  description: string
  officials: object
  discipline: {
    key: string
    display: string
  } // e.g., "RR" (Road Race)
  category: {
    key: string
    display: string
  } // e.g., "Elite Men"
  licencereq: {
    key: string
    display: string
  }
  grading: string // Grading system used
}
```

### Entry (RaceEntry)

```typescript
interface RaceEntry {
  rider: Rider // Full rider object (not just ID)
  grade: string // Assigned grade (e.g., "A", "B", "C") from race.grading
  number: string // Race number/bib
  place: number | null // Finishing position (null = no place assigned)
  gradeChange: boolean // Flag if grade modified from rider.grades[clubSlug]
  tempId?: string // Temporary ID for new riders before server sync
}

// Note: dnf flag removed - handled differently in results phase
```

### Club

```typescript
interface Club {
  url: string
  name: string
  slug: string // Unique identifier (e.g., "ABC")
  website: string
}
```

### Result (for CSV export)

```typescript
interface Result {
  place: number
  number: string
  rider: string // Rider name
}
```

---

## Business Logic Requirements

### Entry Management (Critical)

**Entry Storage Rules:**

1. Each entry must have unique `number + grade` combination
2. Same rider cannot have multiple entries in the race
3. Entries stored in reverse chronological order (newest first)
4. Returns `{ok: boolean, message: string}` for validation feedback

**Place Assignment Rules:**

1. Rider must have a number assigned before place assignment
2. **Duplicate place detection:** If a place is already assigned in that grade, it's removed from the previous entry
3. **Duplicate number detection:** Same number cannot appear twice in same grade
4. Returns `{ok: boolean, message: string}` for UI feedback
5. Place = 0 means "no place assigned"

**New Rider Flow:**

1. Create temporary ID: `"ID" + Math.floor(Math.random() * 10000000)`
2. Store in separate `newRiders` array
3. On upload, include new riders in payload
4. Server returns mapping: `{temp_id: real_id}`
5. **Critical:** Update all entry rider IDs with real IDs
6. Persist updated riders to localStorage

**Upload/Download:**

- **Upload payload:**
  ```json
  {
    "race": raceId,
    "entries": [
      {"rider": riderId, "grade": "A", "number": "1", "place": 1, "dnf": false, "grade_change": false}
    ],
    "newriders": [
      {"id": "ID1234567", "first_name": "John", "last_name": "Doe", ...}
    ]
  }
  ```
- **Server response:** Returns ID mapping for new riders
- **Download:** Fetches existing entries, resolves rider IDs to Rider objects

**CSV Export Format:**

```
LastName,FirstName,Regd,Grade,ShirtNo,Place,LicenceNo,Club,Email,Id
```

Include financial status check per rider.

**localStorage Keys:**

- `entries_{raceId}` - stores `{entries: Entry[], newriders: Rider[]}`
- `user` - stores User object with token
- `races` - caches Race array
- `riders` - caches Rider array
- `clubs` - caches Club array

---

## Route Structure

```
/                    → RaceEntryComponent (requires auth + race selected)
/login               → LoginComponent (public)
/races               → RaceChooserComponent (requires auth)
/entries             → RaceEntryComponent (requires auth + race selected)
/results             → ResultsComponent (requires race selected)
```

**Route Guards:**

1. **Auth Guard:** Redirect to `/login` if not authenticated
2. **Race Guard:** Redirect to `/races` if no race selected

**Main User Flow:**

1. Login → `/login`
2. Authenticated → Redirect to `/races`
3. Select race → Navigate to `/` or `/entries`
4. Manage entries → Add riders, assign places/numbers
5. Upload → Sync to server
6. View results → `/results`

---

## Component Structure (from Angular)

### Pages/Views

1. **LoginComponent** - Email/password form, calls auth service
2. **RaceChooserComponent** - List races, filter by date, select race
3. **RaceEntryComponent** - Main entry management (add riders, assign numbers/grades/places)
4. **ResultsComponent** - Display race results, sorted by place

### Shared Components

5. **HeaderComponent** - Navigation, user info, logout
6. **EntryListComponent** - Display entries table with edit/delete
7. **RiderListComponent** - Searchable, paginated rider table
8. **AddRiderDialogComponent** - Search/add existing rider to race
9. **NewRiderDialogComponent** - Create new rider
10. **UpdateEntryComponent** - Edit entry details (number/grade/place)
11. **BusyDialogComponent** - Loading indicator for long operations

### Dialogs/Modals

- Use MUI Dialog for all modal interactions
- Material Table for rider/entry lists with pagination

---

## State Management Strategy

### React Context Structure

**AuthContext:**

```typescript
{
  user: User | null,
  isAuthenticated: boolean,
  login: (email: string, password: string) => Promise<void>,
  logout: () => void,
  loading: boolean,
  error: string | null
}
```

**RaceContext:**

```typescript
{
  races: Race[],
  selectedRace: Race | null,
  selectRace: (race: Race) => void,
  loadRaces: () => Promise<void>,
  loading: boolean,
  error: string | null
}
```

**RiderContext:**

```typescript
{
  riders: Rider[],
  loadRiders: () => Promise<void>,
  addRider: (rider: Rider) => Promise<Rider>,
  updateRider: (rider: Rider) => Promise<void>,
  loading: boolean
}
```

**EntryContext:**

```typescript
{
  entries: RaceEntry[],
  addEntry: (rider: Rider, details: {number: string, grade: string, gradeChange: boolean}, place?: number) => void,
  removeEntry: (riderId: number) => void,
  updateEntryPlace: (riderId: number, place: number) => void,
  updateRiderVerification: (riderId: string | number, memberDate: string) => void,
  getEntries: (grade?: string) => RaceEntry[],
  clear: () => void,
  // TODO: uploadEntries, downloadEntries, exportCSV for Phase 4
}
```

### localStorage Sync

- Auto-save to localStorage on every state mutation
- Load from localStorage on context initialization
- Keys: `user`, `races`, `riders`, `clubs`, `entries_{raceId}`

---

## Implementation Phases

### Phase 1: Foundation (Week 1-2)

- [x] Project setup (Vite + React + TypeScript)
- [ ] Environment configuration (dev/staging/prod API URLs)
- [ ] Folder structure (`/src/context`, `/src/hooks`, `/src/components`, `/src/services`, `/src/types`)
- [ ] API client wrapper with token injection
- [ ] Auth context + login/logout
- [ ] React Router setup with route guards
- [ ] Basic header component

**Completion Criteria:** User can log in, token persists, protected routes work

### Phase 2: Data Layer (Week 2-3)

- [ ] Race context + service (load, select, cache)
- [ ] Rider context + service (load, paginate, cache)
- [ ] Club context + service (load, cache)
- [ ] Type definitions for all models
- [ ] localStorage helpers

**Completion Criteria:** Can load and display races, riders, clubs from API

### Phase 3: Entry Management (Week 3-5)

- [x] Entry context with business logic (EntryContext.tsx)
- [x] RaceChooserComponent (list + select races)
- [x] RaceEntryComponent (main entry UI with two-column layout)
- [x] Entry list integrated into RaceEntryPage (grade tabs, pagination)
- [x] Rider list integrated into RaceEntryPage (searchable, paginated, clickable rows)
- [x] Entry dialog with membership verification (integrated workflow)
- [x] ActionSidebar with Load Riders action and progress tracking
- [x] Fast data entry: auto-focus race number, Enter key submission
- [x] Membership verification with future date validation
- [x] Grade selection from race.grading with default from rider.grades
- [ ] NewRiderDialogComponent (create new rider)
- [ ] UpdateEntryComponent (edit entry details)
- [ ] Place assignment logic with duplicate handling
- [ ] Duplicate number detection within grade
- [ ] New rider temp ID handling
- [ ] localStorage persistence of entries

**Completion Criteria:** Can create entries, assign places, handle new riders
**Current Status:** Core entry creation complete, optimization done, validation logic pending

### Phase 4: Sync & Results (Week 5-6)

- [ ] Upload entries to server
- [ ] Download entries from server
- [ ] Temp ID → real ID mapping
- [ ] ResultsComponent (display sorted results)
- [ ] CSV export
- [ ] JSON export/import

**Completion Criteria:** Full sync with backend, results display works

### Phase 5: Polish & Testing (Week 6-7)

- [ ] Error handling throughout
- [ ] Loading states and busy indicators
- [ ] Sentry integration
- [ ] PWA service worker configuration
- [ ] Unit tests for critical business logic
- [ ] Integration tests for key workflows
- [ ] E2E tests for happy path

**Completion Criteria:** Production-ready, tested, deployed

---

## Testing Strategy

### Unit Tests (Vitest)

- Auth context (login/logout/session restoration)
- Entry business logic (place assignment, duplicate detection)
- Helper functions (isFinancial, usualGrade)
- API client (token injection, error handling)

### Integration Tests

- Auth flow (login → token storage → protected route access)
- Entry creation flow (add rider → assign number → assign place)
- Upload flow (new riders → temp ID → real ID mapping)

### E2E Tests (Optional - Playwright)

- Complete workflow: login → select race → add entry → upload → view results

**Coverage Goal:** 60-70% on critical business logic paths

---

## Phase 3 Implementation Patterns

### Entry Dialog Form Structure

**Pattern:** MUI Dialog with Box component="form" wrapper

```tsx
<Dialog open={open} onClose={handleClose}>
  <Box component="form" onSubmit={handleSubmit}>
    <DialogTitle>Title</DialogTitle>
    <DialogContent>{/* form fields */}</DialogContent>
    <DialogActions>
      <Button type="submit">Submit</Button>
    </DialogActions>
  </Box>
</Dialog>
```

**Reason:** DialogContent doesn't support component prop, wrapping entire dialog in form enables Enter key submission.

### Membership Verification Flow

**Implementation:** Integrated into entry dialog, not separate dialog

- Check `member_category === 'race'` AND effective date `>= today`
- Date validation: `>= today` (expiry date on card, not issue date)
- Store verified date in `rider.verifiedMemberDate` for later upload
- Conditional rendering: only show date field if `needsMembershipVerification(rider)`
- Auto-focus race number field after valid membership date entry

### Two-Column Layout with Grade Tabs

**Structure:**

- Left column: Rider list (always visible, paginated 10/page, searchable)
- Right column: Entry list (grade tabs, paginated 10/page per grade)
- Grid responsive: `xs={12} md={6}` for mobile/desktop

**Grade Tabs:**

- Parse from `race.grading.split(',').map(trim)`
- Tab labels: `"${grade}/${count}"` (e.g., "C/32")
- Separate pagination per grade tab

### Fast Data Entry Optimizations

1. **Clickable rows:** Entire `ListItemButton` triggers entry dialog
2. **Auto-focus:** `useRef` + `useEffect` with `setTimeout(0)` for React timing
3. **Enter submission:** Form `onSubmit` with `event.preventDefault()`
4. **Re-focus after membership:** `setTimeout(() => inputRef.current?.focus())`

### Progress Tracking Pattern

**Callback-based progress for paginated operations:**

```typescript
type ProgressCallback = (loadedCount: number, totalCount?: number) => void

// Service layer
loadAllRiders(progress?: ProgressCallback) {
  // After each page fetch:
  progress?.(allRiders.length, totalCount)
}

// Context layer
const [loadingCount, setLoadingCount] = useState(0)
const [loadingTotal, setLoadingTotal] = useState<number | null>(null)
loadAllRiders((count, total) => {
  setLoadingCount(count)
  if (total) setLoadingTotal(total)
})

// UI layer
{loading ? `Loading ${loadingCount} / ${loadingTotal}` : `${riders.length} cached`}
```

## Key Technical Considerations

### Offline Support

- All data cached to localStorage
- Graceful degradation when offline
- Sync when reconnected

### Pagination

- Riders endpoint returns `next` link for pagination
- Implement recursive loading until `next === null`

### Error Handling

- User-friendly error messages for validation failures
- API error handling with fallback UI
- Sentry for production error tracking

### Concurrent Operations

- Prevent duplicate uploads with loading flag
- Busy dialog for long-running operations (data sync)

### ID Mapping Critical Path

- New rider creation → temp ID
- Upload → server returns real ID
- **Must update** rider IDs in entries
- **Must persist** updated riders to localStorage
- **Failure to update IDs breaks data integrity**

---

## Migration Gotchas

### Angular → React Patterns

| Angular                      | React                   |
| ---------------------------- | ----------------------- |
| BehaviorSubject + Observable | useState + useContext   |
| Reactive Forms               | React Hook Form         |
| Route Guards                 | Protected Route wrapper |
| Dependency Injection         | Context + custom hooks  |
| ngOnInit                     | useEffect               |
| Angular Material             | Material-UI (MUI)       |
| HttpClient                   | fetch or axios          |

### Breaking Changes to Watch

- Material table pagination props differ
- Form validation patterns differ
- Dialog APIs differ (Angular Material vs MUI)
- Route navigation syntax differs

---

## Future Enhancements (Deferred)

### Phase 3: OIDC Implementation

- Replace token auth with OpenID Connect
- Redirect-based login flow
- Refresh token handling
- Multi-provider support (Google, GitHub, etc.)

### Additional Features

- Expanded test coverage (80%+)
- Offline-first with service worker data sync
- Real-time updates (WebSocket)
- Advanced filtering/search
- Bulk operations
- Export to other formats (PDF, Excel)

---

## Original Angular Codebase Stats

- **Angular Version:** 8.2.12 (released May 2019)
- **Components:** 12
- **Services:** 6
- **Business Logic:** ~830 lines
- **RxJS Usage:** Low complexity (basic BehaviorSubjects)
- **Material Components:** 15+ modules
- **Test Coverage:** Minimal (placeholder tests)

---

## Development Environment

### Prerequisites

- Node.js 18+ (recommend LTS)
- npm or yarn
- VS Code (recommended)

### Initial Setup

```bash
npm create vite@latest . -- --template react-ts
npm install
npm install @mui/material @emotion/react @emotion/styled
npm install react-router-dom
npm install react-hook-form
npm install @sentry/react
npm install -D vitest @testing-library/react @testing-library/jest-dom
```

### Environment Variables

```env
VITE_API_URL=http://localhost:8000  # Development
VITE_API_URL=https://test.cabici.net  # Staging
VITE_API_URL=https://cabici.net  # Production
```

### Run Commands

```bash
npm run dev        # Development server
npm run build      # Production build
npm run test       # Run tests
npm run preview    # Preview production build
```

---

## Additional Resources

- **Original Repo:** https://github.com/stevecassidy/cabici-raceday
- **Backend API:** Separate repository (not included in this rewrite)
- **Observable Data Service Pattern:** Referenced in Angular codebase via Coryrylan blog

---

## Decision Log

| Date       | Decision                           | Rationale                                                                        |
| ---------- | ---------------------------------- | -------------------------------------------------------------------------------- |
| 2026-01-29 | React over Angular update          | Developer expertise in React, solo dev, prefer consistent stack                  |
| 2026-01-29 | New repo vs parallel folder        | Clean separation, distinct deployments, clear git history                        |
| 2026-01-29 | MUI for UI                         | Feature parity with Angular Material, comprehensive components                   |
| 2026-01-29 | React Context vs Zustand           | Sufficient for moderate complexity, one less dependency                          |
| 2026-01-29 | Defer OIDC to Phase 3              | Reduce initial scope, validate core rewrite first                                |
| 2026-01-29 | Vite over CRA/Next                 | Faster dev experience, simpler for SPA use case                                  |
| 2026-01-29 | Vitest over Jest                   | Native ESM support, faster, Vite integration                                     |
| 2026-02-01 | Membership expiry dates            | User clarified: member_date is expiry date (>= today), not issue date (<= today) |
| 2026-02-01 | Integrated membership dialog       | Single dialog workflow faster than separate dialogs for membership + entry       |
| 2026-02-01 | Clickable rows over action buttons | Entire row click reduces target size issues, faster interaction                  |
| 2026-02-01 | Two-column layout always visible   | Riders list always shown for context, no toggle button needed                    |
| 2026-02-01 | Auto-focus + Enter key             | Essential for fast data entry with many riders, minimal clicks                   |
| 2026-02-02 | Box component="form" pattern       | DialogContent doesn't support component prop, wrap dialog in form Box            |

---

**Last Updated:** January 29, 2026  
**Status:** Planning complete, ready for implementation  
**Next Step:** Initialize Vite project and implement Phase 1 (Foundation)
