-- CreateTable
CREATE TABLE "quiz_level" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "quizId" TEXT NOT NULL,
    CONSTRAINT "quiz_level_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "quiz" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "quiz_level_quizId_key" ON "quiz_level"("quizId");

-- CreateIndex
CREATE UNIQUE INDEX "quiz_level_position_key" ON "quiz_level"("position");

-- CreateIndex
CREATE INDEX "quiz_level_isEnabled_position_idx" ON "quiz_level"("isEnabled", "position");

-- CreateTable
CREATE TABLE "screensaver_video" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fileName" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "screensaver_video_position_key" ON "screensaver_video"("position");

-- CreateIndex
CREATE INDEX "screensaver_video_position_idx" ON "screensaver_video"("position");

-- CreateIndex
CREATE INDEX "game_run_quizId_idx" ON "game_run"("quizId");