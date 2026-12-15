-- CreateEnum
CREATE TYPE "PhdCourseStatus" AS ENUM ('PRESCRIBED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "PhdReviewType" AS ENUM ('PROGRESS_REPORT', 'SEMINAR_1', 'SEMINAR_2');

-- CreateEnum
CREATE TYPE "PhdReviewOutcome" AS ENUM ('SATISFACTORY', 'NEEDS_IMPROVEMENT', 'COMPLETED');


-- AlterTable
ALTER TABLE "student_profiles" ADD COLUMN     "phd_mode" TEXT,
ADD COLUMN     "provisional_reg_date" TIMESTAMP(3),
ADD COLUMN     "research_area" TEXT,
ADD COLUMN     "research_stage" TEXT;

-- CreateTable
CREATE TABLE "phd_prescribed_courses" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "course_id" TEXT NOT NULL,
    "is_nptel" BOOLEAN NOT NULL DEFAULT false,
    "status" "PhdCourseStatus" NOT NULL DEFAULT 'PRESCRIBED',
    "grade" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phd_prescribed_courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phd_progress_reviews" (
    "id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "semester_label" TEXT NOT NULL,
    "review_type" "PhdReviewType" NOT NULL,
    "outcome" "PhdReviewOutcome" NOT NULL,
    "topic_title" TEXT,
    "remarks" TEXT,
    "review_date" TIMESTAMP(3) NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "recorded_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "phd_progress_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "phd_prescribed_courses_student_id_course_id_key" ON "phd_prescribed_courses"("student_id", "course_id");

-- CreateIndex
CREATE INDEX "phd_progress_reviews_student_id_review_date_idx" ON "phd_progress_reviews"("student_id", "review_date");

-- AddForeignKey

-- AddForeignKey
ALTER TABLE "phd_prescribed_courses" ADD CONSTRAINT "phd_prescribed_courses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phd_prescribed_courses" ADD CONSTRAINT "phd_prescribed_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phd_progress_reviews" ADD CONSTRAINT "phd_progress_reviews_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "phd_progress_reviews" ADD CONSTRAINT "phd_progress_reviews_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
