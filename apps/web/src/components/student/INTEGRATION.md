# Digital Skill Passport — SkillBridge

## 1. Install the QR dependency

From `apps/web`:

```powershell
npm install qrcode.react
```

If you build through Docker, rebuild the web image after the install:

```powershell
docker compose up -d --build --force-recreate web
```

## 2. Copy files

Place:

```text
DigitalSkillPassport.jsx
digital-skill-passport.css
```

under:

```text
apps/web/src/components/student/
```

## 3. Render it in Student.jsx

Add:

```jsx
import DigitalSkillPassport from '../components/student/DigitalSkillPassport';
```

Then, inside the Student dashboard JSX:

```jsx
<DigitalSkillPassport
  student={{
    name: student?.name,
    studentId: student?.id || student?.userId,
    targetRole: targetRole,
    institution: student?.institutionName || student?.college,
    avatar: student?.avatar || student?.profileImage,
    skills: student?.skills || intelligence?.skills,
    readiness: student?.readiness,
  }}
  skills={intelligence?.skills || student?.skills}
  readiness={student?.readiness || intelligence?.readiness}
  marketAlignedCount={
    intelligence?.marketAlignedCount
  }
  skillsToImprove={
    intelligence?.skillsToImprove
  }
/>
```

Use the actual variable names from your existing Student.jsx if they differ.

## 4. Verification URL

The QR encodes:

```text
/current-origin/student/skill-passport/verify/<student-id>
```

For the QR to open a real verification page, add a route in your existing React router:

```jsx
<Route
  path="/student/skill-passport/verify/:studentId"
  element={<SkillPassportVerification />}
/>
```

The scanner uses the browser `BarcodeDetector` API where supported and requests the device camera. HTTPS or localhost is required by browsers for camera access.

## 5. Important security note

The QR should identify a SkillBridge verification record, not contain private student data directly. The verification page should fetch the current public profile from the API using the ID.

For a production version, issue a random public verification token instead of exposing the internal user UUID.
