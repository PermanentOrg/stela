SELECT
  archive.archivenbr AS "archiveNbr",
  account.accountid AS "callerAccountId",
  thumbnail_record.archivenbr AS "thumbnailRecordArchiveNbr",
  thumbnail_record.imageratio AS "thumbnailRecordImageRatio",
  JSONB_STRIP_NULLS(
    JSONB_BUILD_OBJECT(
      '200',
      CASE
        WHEN thumbnail_record.thumburl200 IS NOT NULL
          THEN :keyPrefix || thumbnail_record.archivenbr || '.thumb.w200'
      END,
      '256',
      CASE
        WHEN thumbnail_record.thumbnail256 IS NOT NULL
          THEN thumbnail_record.thumbnail256cloudpath
      END,
      '500',
      CASE
        WHEN thumbnail_record.thumburl500 IS NOT NULL
          THEN :keyPrefix || thumbnail_record.archivenbr || '.thumb.w500'
      END,
      '1000',
      CASE
        WHEN thumbnail_record.thumburl1000 IS NOT NULL
          THEN :keyPrefix || thumbnail_record.archivenbr || '.thumb.w1000'
      END,
      '2000',
      CASE
        WHEN thumbnail_record.thumburl2000 IS NOT NULL
          THEN :keyPrefix || thumbnail_record.archivenbr || '.thumb.w2000'
      END
    )
  ) AS "thumbnailRecordSourceKeys"
FROM archive
INNER JOIN account_archive
  ON
    archive.archiveid = account_archive.archiveid
    AND account_archive.accessrole IN (
      'access.role.owner',
      'access.role.manager'
    )
    AND account_archive.status = 'status.generic.ok'
INNER JOIN account
  ON
    account_archive.accountid = account.accountid
    AND account.primaryemail = :email
LEFT JOIN record AS thumbnail_record
  ON
    archive.archiveid = thumbnail_record.archiveid
    AND thumbnail_record.recordid = :thumbnailRecordId
    AND thumbnail_record.status != 'status.generic.deleted'
WHERE
  archive.archiveid = :archiveId
  AND archive.status != 'status.generic.deleted';
