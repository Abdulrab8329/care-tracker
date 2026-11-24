-- AlterTable: Add Cloudinary image metadata fields to medicines
ALTER TABLE "medicines" ADD COLUMN "image_url" TEXT;
ALTER TABLE "medicines" ADD COLUMN "image_public_id" TEXT;
ALTER TABLE "medicines" ADD COLUMN "image_format" TEXT;
ALTER TABLE "medicines" ADD COLUMN "image_size_bytes" INTEGER;
