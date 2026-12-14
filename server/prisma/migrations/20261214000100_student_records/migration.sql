ALTER TYPE "RoleCode" ADD VALUE 'DIRECTOR';
ALTER TYPE "RoleCode" ADD VALUE 'REGISTRAR';
CREATE TABLE "student_addresses" (
  "student_id" TEXT PRIMARY KEY REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "permanent_address" TEXT,
  "correspondence_address" TEXT
);
