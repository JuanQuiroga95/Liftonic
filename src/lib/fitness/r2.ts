import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'

/**
 * Firma una subida directa del navegador al bucket de R2 (el mismo que Liftonic
 * y los videos de Fitness). Cada uso tiene su prefijo en `key`, así nadie pisa
 * objetos de otro. Devuelve null si el storage no está configurado.
 */
export async function firmarSubidaR2(key: string, contentType: string, size: number) {
  const { R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL } = process.env
  if (![R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, R2_PUBLIC_URL].every(Boolean)) return null
  const client = new S3Client({ region: 'auto', requestChecksumCalculation: 'WHEN_REQUIRED', endpoint: R2_ENDPOINT, credentials: { accessKeyId: R2_ACCESS_KEY_ID!, secretAccessKey: R2_SECRET_ACCESS_KEY! } })
  const signedUrl = await getSignedUrl(client, new PutObjectCommand({ Bucket: R2_BUCKET_NAME, Key: key, ContentType: contentType, ContentLength: size }), { expiresIn: 300 })
  return { signedUrl, publicUrl: `${R2_PUBLIC_URL!.replace(/\/$/, '')}/${key}` }
}
