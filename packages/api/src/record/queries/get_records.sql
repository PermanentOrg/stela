WITH RECURSIVE candidate_records AS (
  SELECT recordid
  FROM record
  WHERE
    (:recordIds::BIGINT[] IS NULL OR recordid = ANY(:recordIds::BIGINT[]))
    AND (:archiveId::BIGINT IS NULL OR archiveid = :archiveId::BIGINT)
    AND status != 'status.generic.deleted'
),

aggregated_files AS (
  (SELECT
    record_file.recordid,
    ARRAY_AGG(JSONB_BUILD_OBJECT(
      'fileId',
      file.fileid::TEXT,
      'size',
      file.size,
      'format',
      file.format,
      'type',
      file.type,
      'fileUrl',
      file.fileurl,
      'downloadUrl',
      file.downloadurl,
      'createdAt',
      file.createddt,
      'updatedAt',
      file.updateddt
    )) AS files
  FROM
    record_file
  INNER JOIN
    file
    ON record_file.fileid = file.fileid
  INNER JOIN
    candidate_records
    ON record_file.recordid = candidate_records.recordid
  WHERE
    file.status != 'status.generic.deleted'
  GROUP BY record_file.recordid)
),

aggregated_tags AS (
  SELECT
    tag_link.refid,
    ARRAY_AGG(JSONB_BUILD_OBJECT(
      'id',
      tag.tagid::TEXT,
      'name',
      tag.name,
      'type',
      tag.type
    )) AS tags
  FROM
    tag_link
  INNER JOIN
    tag
    ON
      tag_link.tagid = tag.tagid
      AND tag.status = 'status.generic.ok'
  INNER JOIN
    candidate_records
    ON tag_link.refid = candidate_records.recordid
  WHERE
    tag_link.reftable = 'record'
    AND tag_link.status = 'status.generic.ok'
  GROUP BY tag_link.refid
),

aggregated_shares AS (
  SELECT
    share.folder_linkid,
    ARRAY_AGG(JSONB_BUILD_OBJECT(
      'id',
      share.shareid::TEXT,
      'accessRole',
      share.accessrole,
      'status',
      share.status,
      'archive',
      JSONB_BUILD_OBJECT(
        'thumbUrl200',
        archive.thumburl200,
        'name',
        profile_item.string1,
        'id',
        archive.archiveid::TEXT
      )
    )) AS shares_as_json
  FROM share
  INNER JOIN archive
    ON share.archiveid = archive.archiveid
  INNER JOIN profile_item
    ON archive.archiveid = profile_item.archiveid
  INNER JOIN folder_link
    ON share.folder_linkid = folder_link.folder_linkid
  INNER JOIN candidate_records
    ON folder_link.recordid = candidate_records.recordid
  WHERE
    profile_item.fieldnameui = 'profile.basic'
    AND profile_item.status = 'status.generic.ok'
    AND profile_item.string1 IS NOT NULL
    AND share.status != 'status.generic.deleted'
  GROUP BY share.folder_linkid
),

aggregated_pending_shares AS (
  SELECT
    invite_share.folder_linkid,
    ARRAY_AGG(JSONB_BUILD_OBJECT(
      'id', invite.inviteid::TEXT,
      'email', invite.email,
      'name', invite.fullname,
      'accessRole', invite_share.accessrole
    )) AS pending_shares_as_json
  FROM invite_share
  INNER JOIN invite ON invite_share.inviteid = invite.inviteid
  INNER JOIN
    folder_link
    ON invite_share.folder_linkid = folder_link.folder_linkid
  INNER JOIN
    candidate_records
    ON folder_link.recordid = candidate_records.recordid
  WHERE
    invite_share.status = 'status.invite.pending'
    AND invite.status = 'status.invite.pending'
  GROUP BY invite_share.folder_linkid
),

processing_retry_attempts AS (
  SELECT
    event.entity_id,
    COUNT(*) AS retry_attempts
  FROM event
  INNER JOIN candidate_records
    ON event.entity_id = candidate_records.recordid::TEXT
  WHERE
    event.entity = 'record'
    AND event.action = 'request_reprocess'
  GROUP BY event.entity_id
),

ancestor_unrestricted_share_tokens (
  parentfolder_linkid,
  recordid,
  urltoken
) AS (
  SELECT
    folder_link.parentfolder_linkid,
    folder_link.recordid,
    shareby_url.urltoken
  FROM folder_link
  INNER JOIN candidate_records
    ON folder_link.recordid = candidate_records.recordid
  LEFT JOIN shareby_url
    ON
      folder_link.folder_linkid = shareby_url.folder_linkid
      AND shareby_url.unrestricted
      AND (
        shareby_url.expiresdt IS NULL
        OR shareby_url.expiresdt > CURRENT_TIMESTAMP
      )
  UNION
  SELECT
    folder_link.parentfolder_linkid,
    ancestor_unrestricted_share_tokens.recordid,
    shareby_url.urltoken
  FROM folder_link
  INNER JOIN
    ancestor_unrestricted_share_tokens
    ON
      folder_link.folder_linkid
      = ancestor_unrestricted_share_tokens.parentfolder_linkid
  LEFT JOIN shareby_url
    ON
      folder_link.folder_linkid = shareby_url.folder_linkid
      AND shareby_url.unrestricted
      AND (
        shareby_url.expiresdt IS NULL
        OR shareby_url.expiresdt > CURRENT_TIMESTAMP
      )
),

aggregated_ancestor_unrestricted_share_tokens AS (
  SELECT
    recordid,
    ARRAY_AGG(urltoken) FILTER (WHERE urltoken IS NOT NULL) AS tokens
  FROM
    ancestor_unrestricted_share_tokens
  GROUP BY recordid
),

all_records AS (
  SELECT DISTINCT ON (record.recordid)
    record.recordid AS id,
    record.recordid AS "recordId",
    record.displayname AS "displayName",
    record.archiveid AS "archiveId",
    record.archivenbr AS "archiveNumber",
    record.description,
    record.publicdt AS "publicAt",
    record.downloadname AS "downloadName",
    record.uploadfilename AS "uploadFileName",
    record.uploadaccountid AS "uploadAccountId",
    record.uploadpayeraccountid AS "uploadPayerAccountId",
    record.size,
    record.displaydt AS "displayDate",
    record.displaytime AS "displayTime",
    record.derivedcreateddt AS "fileCreatedAt",
    record.imageratio AS "imageRatio",
    record.thumburl200 AS "thumbUrl200",
    record.thumburl500 AS "thumbUrl500",
    record.thumburl1000 AS "thumbUrl1000",
    record.thumburl2000 AS "thumbUrl2000",
    record.status,
    record.type,
    record.createddt AS "createdAt",
    record.updateddt AS "updatedAt",
    record.alttext AS "altText",
    aggregated_files.files,
    folder_link.folder_linkid AS "folderLinkId",
    folder_link.type AS "folderLinkType",
    folder_link.parentfolderid AS "parentFolderId",
    folder_link.parentfolder_linkid AS "parentFolderLinkId",
    parent_folder.archivenbr AS "parentFolderArchiveNumber",
    aggregated_tags.tags,
    archive.archivenbr AS "archiveArchiveNumber",
    aggregated_shares.shares_as_json AS shares,
    COALESCE(
      processing_retry_attempts.retry_attempts, 0
    ) AS "processingRetryAttempts",
    COALESCE(record.publicdt <= NOW(), FALSE) AS "isPublic",
    CASE
      WHEN
        EXISTS (
          SELECT 1 FROM UNNEST(aggregated_files.files) AS files
          WHERE
            (
              files ->> 'format' = 'file.format.archivematica.access'
              AND files ->> 'type' != 'type.file.unknown.null'
            )
            OR files ->> 'format' = 'file.format.converted'
        )
        THEN 'ok'
      WHEN
        EXISTS (
          SELECT 1 FROM UNNEST(aggregated_files.files) AS files
          WHERE
            files ->> 'format' = 'file.format.original'
            AND files ->> 'type' IN (
              'type.file.image.bmp',
              'type.file.image.gif',
              'type.file.image.jpeg',
              'type.file.image.png',
              'type.file.image.tiff',
              'type.file.image.tif',
              'type.file.image.jpg',
              'type.file.image.heic',
              'type.file.video.avi',
              'type.file.video.mov',
              'type.file.video.ogv',
              'type.file.video.webm',
              'type.file.video.mp4',
              'type.file.document.doc',
              'type.file.document.docx',
              'type.file.document.rtf',
              'type.file.document.eml',
              'type.file.document.odt',
              'type.file.document.txt',
              'type.file.pdf.pdf',
              'type.file.pdf.pdfa',
              'type.file.presentation.ppt',
              'type.file.presentation.pptx',
              'type.file.presentation.key',
              'type.file.presentation.odp',
              'type.file.spreadsheet.xls',
              'type.file.spreadsheet.xlsx',
              'type.file.spreadsheet.ods',
              'type.file.audio.aac',
              'type.file.audio.aiff',
              'type.file.audio.flac',
              'type.file.audio.m4a',
              'type.file.audio.ogg',
              'type.file.audio.wav',
              'type.file.audio.wma',
              'type.file.audio.mp3'
            )
        )
        AND record.createddt > CURRENT_TIMESTAMP - '1 day'::INTERVAL
        THEN 'processing'
      WHEN
        EXISTS (
          SELECT 1 FROM UNNEST(aggregated_files.files) AS files
          WHERE
            files ->> 'format' = 'file.format.original'
            AND files ->> 'type' IN (
              'type.file.image.bmp',
              'type.file.image.gif',
              'type.file.image.jpeg',
              'type.file.image.png',
              'type.file.image.tiff',
              'type.file.image.tif',
              'type.file.image.jpg',
              'type.file.image.heic',
              'type.file.video.avi',
              'type.file.video.mov',
              'type.file.video.ogv',
              'type.file.video.webm',
              'type.file.video.mp4',
              'type.file.document.doc',
              'type.file.document.docx',
              'type.file.document.rtf',
              'type.file.document.eml',
              'type.file.document.odt',
              'type.file.document.txt',
              'type.file.pdf.pdf',
              'type.file.pdf.pdfa',
              'type.file.presentation.ppt',
              'type.file.presentation.pptx',
              'type.file.presentation.key',
              'type.file.presentation.odp',
              'type.file.spreadsheet.xls',
              'type.file.spreadsheet.xlsx',
              'type.file.spreadsheet.ods',
              'type.file.audio.aac',
              'type.file.audio.aiff',
              'type.file.audio.flac',
              'type.file.audio.m4a',
              'type.file.audio.ogg',
              'type.file.audio.wav',
              'type.file.audio.wma',
              'type.file.audio.mp3'
            )
        )
        AND record.createddt <= CURRENT_TIMESTAMP - '1 day'::INTERVAL
        THEN 'failed'
    END AS "accessCopyStatus",
    CASE
      WHEN
        EXISTS (
          SELECT 1
          FROM account_archive
          INNER JOIN account
            ON
              account_archive.accountid = account.accountid
              AND LOWER(account.primaryemail) = LOWER(:accountEmail)
              AND account.status = 'status.auth.ok'
          WHERE
            account_archive.archiveid = record.archiveid
            AND account_archive.status = 'status.generic.ok'
            AND account_archive.accessrole IN (
              'access.role.owner', 'access.role.manager'
            )
        )
        THEN aggregated_pending_shares.pending_shares_as_json
    END AS "pendingShares",
    JSON_BUILD_OBJECT(
      'width256Status',
      CASE
        WHEN record.thumbnail256 IS NOT NULL THEN 'ok'
        WHEN
          EXISTS (
            SELECT 1 FROM UNNEST(aggregated_files.files) AS files
            WHERE
              files ->> 'format' = 'file.format.original'
              AND files ->> 'type' IN (
                'type.file.image.bmp',
                'type.file.image.gif',
                'type.file.image.jpeg',
                'type.file.image.png',
                'type.file.image.tiff',
                'type.file.image.tif',
                'type.file.image.jpg',
                'type.file.image.heic',
                'type.file.document.doc',
                'type.file.document.docx',
                'type.file.document.rtf',
                'type.file.document.eml',
                'type.file.document.odt',
                'type.file.pdf.pdf',
                'type.file.pdf.pdfa',
                'type.file.presentation.ppt',
                'type.file.presentation.pptx',
                'type.file.presentation.key',
                'type.file.presentation.odp',
                'type.file.spreadsheet.xls',
                'type.file.spreadsheet.xlsx',
                'type.file.spreadsheet.ods'
              )
          )
          AND record.createddt > CURRENT_TIMESTAMP - '1 day'::INTERVAL
          THEN 'processing'
        WHEN record.thumburl500 IS NOT NULL THEN NULL
        WHEN
          EXISTS (
            SELECT 1 FROM UNNEST(aggregated_files.files) AS files
            WHERE
              files ->> 'format' = 'file.format.original'
              AND files ->> 'type' IN (
                'type.file.image.bmp',
                'type.file.image.gif',
                'type.file.image.jpeg',
                'type.file.image.png',
                'type.file.image.tiff',
                'type.file.image.tif',
                'type.file.image.jpg',
                'type.file.image.heic',
                'type.file.document.doc',
                'type.file.document.docx',
                'type.file.document.rtf',
                'type.file.document.eml',
                'type.file.document.odt',
                'type.file.pdf.pdf',
                'type.file.pdf.pdfa',
                'type.file.presentation.ppt',
                'type.file.presentation.pptx',
                'type.file.presentation.key',
                'type.file.presentation.odp',
                'type.file.spreadsheet.xls',
                'type.file.spreadsheet.xlsx',
                'type.file.spreadsheet.ods'
              )
          )
          AND record.createddt <= CURRENT_TIMESTAMP - '1 day'::INTERVAL
          THEN 'failed'
      END,
      '200',
      record.thumburl200,
      '500',
      record.thumburl500,
      '1000',
      record.thumburl1000,
      '2000',
      record.thumburl2000,
      '256',
      record.thumbnail256
    ) AS "thumbnailUrls",
    JSON_BUILD_OBJECT(
      'id',
      locn.locnid::TEXT,
      'name',
      locn.name,
      'sublocation',
      locn.sublocation,
      'city',
      locn.city,
      'state',
      locn.adminonename,
      'postalCode',
      locn.postalcode,
      'country',
      locn.country,
      'latitude',
      locn.latitude,
      'longitude',
      locn.longitude,
      'altitudeMeters',
      locn.altitudemeters,
      'precision',
      locn.locationprecision,
      'streetNumber',
      locn.streetnumber,
      'streetName',
      locn.streetname,
      'locality',
      locn.locality,
      'county',
      locn.admintwoname,
      'countryCode',
      locn.countrycode,
      'displayName',
      locn.displayname,
      'timezone',
      record.timezone
    ) AS location,
    JSON_BUILD_OBJECT(
      'id',
      archive.archiveid::TEXT,
      'archiveNumber',
      archive.archivenbr,
      'name',
      profile_item.string1
    ) AS archive,
    (
      SELECT account_archive.accessrole
      FROM account_archive
      INNER JOIN account
        ON account_archive.accountid = account.accountid
      WHERE
        :accountEmail IS NOT NULL
        AND account_archive.archiveid = record.archiveid
        AND LOWER(account.primaryemail) = LOWER(:accountEmail)
        AND account_archive.status = 'status.generic.ok'
        AND account.status = 'status.auth.ok'
    ) AS "archiveAccessRole",
    (
      SELECT
        ARRAY_AGG(
          JSONB_BUILD_OBJECT(
            'archiveAccessRole',
            account_archive.accessrole,
            'shareAccessRole',
            access.accessrole
          )
        )
      FROM access
      INNER JOIN folder_link AS share_folder_link
        ON
          access.folder_linkid = share_folder_link.folder_linkid
          AND share_folder_link.recordid = record.recordid
          AND share_folder_link.status = 'status.generic.ok'
      INNER JOIN account_archive
        ON
          access.archiveid = account_archive.archiveid
          AND account_archive.status = 'status.generic.ok'
      INNER JOIN account
        ON
          account_archive.accountid = account.accountid
          AND LOWER(account.primaryemail) = LOWER(:accountEmail)
          AND account.status = 'status.auth.ok'
      WHERE
        access.status = 'status.generic.ok'
    ) AS "shareAccessRoles",
    (
      :shareToken::TEXT IS NOT NULL
      AND :shareToken = ANY(
        aggregated_ancestor_unrestricted_share_tokens.tokens
      )
    ) AS "shareTokenGrantsAccess"
  FROM
    record
  INNER JOIN
    archive
    ON
      record.archiveid = archive.archiveid
      AND archive.status != 'status.generic.deleted'
      AND archive.status IS NOT NULL
  LEFT JOIN
    profile_item
    ON
      archive.archiveid = profile_item.archiveid
      AND profile_item.fieldnameui = 'profile.basic'
      AND profile_item.status = 'status.generic.ok'
      AND profile_item.string1 IS NOT NULL
  INNER JOIN
    account_archive AS record_account_archive
    ON
      record.archiveid = record_account_archive.archiveid
      AND record_account_archive.status = 'status.generic.ok'
  INNER JOIN
    account AS record_account
    ON record_account_archive.accountid = record_account.accountid
  INNER JOIN
    aggregated_files
    ON record.recordid = aggregated_files.recordid
  LEFT JOIN
    aggregated_tags
    ON record.recordid = aggregated_tags.refid
  LEFT JOIN
    locn
    ON record.locnid = locn.locnid
  INNER JOIN
    folder_link
    ON
      record.recordid = folder_link.recordid
      AND folder_link.status = 'status.generic.ok'
  INNER JOIN
    folder AS parent_folder
    ON
      folder_link.parentfolderid = parent_folder.folderid
      AND parent_folder.status != 'status.generic.deleted'
  LEFT JOIN
    access AS share_access
    ON
      folder_link.folder_linkid = share_access.folder_linkid
      AND share_access.status = 'status.generic.ok'
  LEFT JOIN
    account_archive AS share_account_archive
    ON
      share_access.archiveid = share_account_archive.archiveid
      AND share_account_archive.status = 'status.generic.ok'
  LEFT JOIN
    account AS share_account
    ON share_account_archive.accountid = share_account.accountid
  LEFT JOIN
    aggregated_shares
    ON folder_link.folder_linkid = aggregated_shares.folder_linkid
  LEFT JOIN
    aggregated_pending_shares
    ON folder_link.folder_linkid = aggregated_pending_shares.folder_linkid
  LEFT JOIN
    processing_retry_attempts
    ON record.recordid::TEXT = processing_retry_attempts.entity_id
  LEFT JOIN
    aggregated_ancestor_unrestricted_share_tokens
    ON record.recordid = aggregated_ancestor_unrestricted_share_tokens.recordid
  INNER JOIN
    candidate_records
    ON record.recordid = candidate_records.recordid
  WHERE
    (
      (
        LOWER(record_account.primaryemail) = LOWER(:accountEmail)
        AND record_account.status = 'status.auth.ok'
      )
      OR (
        LOWER(share_account.primaryemail) = LOWER(:accountEmail)
        AND share_account.status = 'status.auth.ok'
      )
      OR (record.publicdt IS NOT NULL AND record.publicdt <= NOW())
      OR (
        :shareToken::TEXT IS NOT NULL
        AND :shareToken = ANY(
          aggregated_ancestor_unrestricted_share_tokens.tokens
        )
      )
    )
    AND record.status != 'status.generic.deleted'
  ORDER BY record.recordid ASC
),

ranked_records AS (
  SELECT
    *,
    ROW_NUMBER() OVER (ORDER BY id::BIGINT ASC) AS rank
  FROM all_records
),

cursor AS (
  SELECT rank
  FROM
    ranked_records
  WHERE
    id = :cursor
),

total_pages AS (
  SELECT CEILING(COUNT(*)::FLOAT / :pageSize) AS total_pages
  FROM all_records
)

SELECT
  ranked_records.*,
  (SELECT total_pages.total_pages FROM total_pages) AS "totalPages"
FROM ranked_records
WHERE
  ranked_records.rank > COALESCE((SELECT cursor.rank FROM cursor), 0)
ORDER BY ranked_records.rank ASC
LIMIT :pageSize;
