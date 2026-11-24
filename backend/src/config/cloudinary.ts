import crypto from 'crypto';
import axios from 'axios';
import { env } from './env';
import { AppError } from '../modules/auth/auth.service';
import { logger } from './logger';

export interface CloudinaryUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  signature: string;
  uploadUrl: string;
}

export interface VerifiedAsset {
  secureUrl: string;
  publicId: string;
  format: string;
  bytes: number;
  width?: number;
  height?: number;
}

export const CLOUDINARY_FOLDER = 'caretracker/medicines';
const ALLOWED_FORMATS = ['jpg', 'jpeg', 'png', 'webp'];
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const cloudinaryService = {
  /**
   * Generate signed Cloudinary upload parameters for a specific medicine.
   * Note: publicId contains only the filename (med_<medicineId>_<timestamp>),
   * without folder prefix, because Cloudinary automatically prepends the folder parameter.
   */
  generateUploadSignature(medicineId: string): CloudinaryUploadParams {
    const timestamp = Math.floor(Date.now() / 1000);
    const publicId = `med_${medicineId}_${timestamp}`;

    // Cloudinary signature requires parameters sorted alphabetically: folder, public_id, timestamp
    const paramsToSign = `folder=${CLOUDINARY_FOLDER}&public_id=${publicId}&timestamp=${timestamp}`;
    const signature = crypto
      .createHash('sha1')
      .update(`${paramsToSign}${env.CLOUDINARY_API_SECRET}`)
      .digest('hex');

    return {
      cloudName: env.CLOUDINARY_CLOUD_NAME,
      apiKey: env.CLOUDINARY_API_KEY,
      timestamp,
      folder: CLOUDINARY_FOLDER,
      publicId,
      signature,
      uploadUrl: `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    };
  },

  /**
   * Verify an uploaded asset directly from Cloudinary's Admin API.
   * Zero Trust: Validates public_id pattern, resource_type, format, and file size.
   * Note: The publicId returned by Cloudinary includes the folder prefix:
   *       caretracker/medicines/med_<medicineId>_<timestamp>
   */
  async verifyAsset(medicineId: string, publicId: string): Promise<VerifiedAsset> {
    // 1. Guard against duplicate folder prefix
    if (publicId.includes(`${CLOUDINARY_FOLDER}/${CLOUDINARY_FOLDER}`)) {
      throw new AppError(
        400,
        'Duplicate folder prefix detected in asset public ID',
        'DUPLICATE_FOLDER_PREFIX'
      );
    }

    // 2. Validate expected prefix and medicine ownership
    const expectedPrefix = `${CLOUDINARY_FOLDER}/med_${medicineId}_`;
    if (!publicId.startsWith(expectedPrefix)) {
      throw new AppError(
        400,
        'Asset public ID does not belong to the requested medicine',
        'UNAUTHORIZED_ASSET_PREFIX'
      );
    }

    // 3. Validate suffix contains only numeric timestamp
    const suffix = publicId.slice(expectedPrefix.length);
    if (!/^\d+$/.test(suffix)) {
      throw new AppError(
        400,
        'Asset public ID has an invalid format',
        'INVALID_ASSET_PUBLIC_ID'
      );
    }

    try {
      const authHeader = Buffer.from(
        `${env.CLOUDINARY_API_KEY}:${env.CLOUDINARY_API_SECRET}`
      ).toString('base64');

      const url = `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/resources/image/upload/${encodeURIComponent(
        publicId
      )}`;

      const response = await axios.get(url, {
        headers: {
          Authorization: `Basic ${authHeader}`,
        },
        timeout: 10000,
      });

      const asset = response.data;

      if (!asset || asset.resource_type !== 'image') {
        throw new AppError(400, 'Uploaded asset is not a valid image', 'INVALID_ASSET_TYPE');
      }

      const format = (asset.format || '').toLowerCase();
      if (!ALLOWED_FORMATS.includes(format)) {
        throw new AppError(
          400,
          `Unsupported image format (${format}). Allowed formats: ${ALLOWED_FORMATS.join(', ')}`,
          'UNSUPPORTED_IMAGE_FORMAT'
        );
      }

      const bytes = asset.bytes || 0;
      if (bytes > MAX_FILE_SIZE_BYTES) {
        throw new AppError(
          400,
          `Image exceeds maximum allowed size of 5 MB (actual: ${(bytes / (1024 * 1024)).toFixed(2)} MB)`,
          'FILE_TOO_LARGE'
        );
      }

      return {
        secureUrl: asset.secure_url,
        publicId: asset.public_id,
        format,
        bytes,
        width: asset.width,
        height: asset.height,
      };
    } catch (err: any) {
      if (err instanceof AppError) throw err;

      if (err.response?.status === 404) {
        throw new AppError(
          404,
          'Image was not found on Cloudinary. Ensure upload completed before confirming.',
          'ASSET_NOT_FOUND'
        );
      }

      logger.error({ err: err.message }, 'Cloudinary asset verification failed');
      throw new AppError(502, 'Failed to verify uploaded asset with Cloudinary', 'CLOUDINARY_VERIFICATION_FAILED');
    }
  },

  /**
   * Safely delete an asset from Cloudinary using the Destroy API.
   * Tolerates missing assets without throwing errors.
   */
  async destroyAsset(publicId: string): Promise<boolean> {
    if (!publicId) return true;

    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const paramsToSign = `public_id=${publicId}&timestamp=${timestamp}`;
      const signature = crypto
        .createHash('sha1')
        .update(`${paramsToSign}${env.CLOUDINARY_API_SECRET}`)
        .digest('hex');

      const url = `https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/destroy`;

      const response = await axios.post(
        url,
        {
          public_id: publicId,
          timestamp,
          api_key: env.CLOUDINARY_API_KEY,
          signature,
        },
        { timeout: 10000 }
      );

      logger.info({ publicId, result: response.data?.result }, 'Cloudinary asset destroyed');
      return response.data?.result === 'ok';
    } catch (err: any) {
      logger.warn({ err: err.message, publicId }, 'Failed to delete Cloudinary asset (safe fallback)');
      return false;
    }
  },
};
