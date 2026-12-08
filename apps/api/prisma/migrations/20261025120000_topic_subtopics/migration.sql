-- Concrete subtopics for each roadmap topic (Personalized Roadmap Generation).
ALTER TABLE "RoadmapTopic" ADD COLUMN "subtopics" JSONB NOT NULL DEFAULT '[]';
