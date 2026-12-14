CREATE TABLE "programme_curriculum_entries" (
 "id" TEXT PRIMARY KEY,
 "programme_id" TEXT NOT NULL REFERENCES "programmes"("id") ON UPDATE CASCADE ON DELETE CASCADE,
 "course_id" TEXT NOT NULL REFERENCES "courses"("id") ON UPDATE CASCADE ON DELETE CASCADE,
 "curriculum_year" INTEGER NOT NULL DEFAULT 2025,
 "category" TEXT NOT NULL,
 "recommended_semester" INTEGER CHECK ("recommended_semester" BETWEEN 1 AND 10),
 "prerequisites" TEXT,
 "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "curriculum_programme_course_year" ON "programme_curriculum_entries" ("programme_id","course_id","curriculum_year");
CREATE INDEX "curriculum_course" ON "programme_curriculum_entries" ("course_id");
CREATE INDEX "curriculum_filters" ON "programme_curriculum_entries" ("programme_id","curriculum_year","category","recommended_semester");
