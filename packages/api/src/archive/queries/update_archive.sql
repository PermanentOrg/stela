UPDATE archive
SET
  milestonesortorder = COALESCE(:milestoneSortOrder, milestonesortorder),
  allowpublicdownload = COALESCE(:allowPublicDownload, allowpublicdownload),
  type = COALESCE(:type, type),
  payeraccountid = COALESCE(:payerAccountId, payeraccountid),
  thumbarchivenbr = CASE
    WHEN :setThumbnail::BOOLEAN THEN :thumbArchiveNbr::TEXT ELSE thumbarchivenbr
  END,
  imageratio = CASE
    WHEN :setThumbnail::BOOLEAN THEN :imageRatio::NUMERIC ELSE imageratio
  END,
  thumburl200 = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN (:thumbnails::JSONB ->> '200')
    ELSE thumburl200
  END,
  thumbnail256 = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN (:thumbnails::JSONB ->> '256')
    ELSE thumbnail256
  END,
  thumbnail256cloudpath = CASE
    WHEN :setThumbnail::BOOLEAN THEN :thumbnail256CloudPath::TEXT
    ELSE thumbnail256cloudpath
  END,
  thumburl500 = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN (:thumbnails::JSONB ->> '500')
    ELSE thumburl500
  END,
  thumburl1000 = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN (:thumbnails::JSONB ->> '1000')
    ELSE thumburl1000
  END,
  thumburl2000 = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN (:thumbnails::JSONB ->> '2000')
    ELSE thumburl2000
  END,
  thumbdt = CASE
    WHEN
      :setThumbnail::BOOLEAN
      THEN CURRENT_TIMESTAMP + '1 year'::INTERVAL
    ELSE thumbdt
  END,
  thumbstatus = CASE
    WHEN :setThumbnail::BOOLEAN THEN 'status.generic.ok' ELSE thumbstatus
  END,
  status = CASE
    WHEN
      :setThumbnail::BOOLEAN AND status = 'status.archive.gen_avatar'
      THEN 'status.generic.ok'
    ELSE status
  END,
  updateddt = CURRENT_TIMESTAMP
WHERE
  archiveid = :archiveId
  AND status != 'status.generic.deleted'
  AND EXISTS (
    SELECT 1
    FROM account_archive
    INNER JOIN account ON account_archive.accountid = account.accountid
    WHERE
      account.primaryemail = :email
      AND account_archive.archiveid = :archiveId
      AND account_archive.accessrole IN (
        'access.role.owner',
        'access.role.manager'
      )
      AND account_archive.status = 'status.generic.ok'
  )
RETURNING archiveid AS "archiveId";
