WITH all_milestones AS (
  SELECT
    profile_item.profile_itemid::text AS id,
    profile_item.string1 AS title,
    profile_item.string2 AS description,
    profile_item.day1::text AS "startDate",
    profile_item.day2::text AS "endDate",
    profile_item.createddt AS "createdAt",
    profile_item.updateddt AS "updatedAt",
    JSON_BUILD_OBJECT(
      'id',
      locn.locnid::text,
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
      locn.displayname
    ) AS location
  FROM profile_item
  LEFT JOIN locn ON profile_item.locnid1 = locn.locnid
  WHERE
    profile_item.fieldnameui = 'profile.milestone'
    AND profile_item.archiveid = :archiveId
    AND profile_item.status != 'status.generic.deleted'
    AND (
      profile_item.publicdt <= CURRENT_TIMESTAMP
      OR EXISTS (
        SELECT 1
        FROM account_archive
        INNER JOIN account
          ON account_archive.accountid = account.accountid
        WHERE
          account_archive.archiveid = :archiveId
          AND :email::text IS NOT NULL
          AND LOWER(account.primaryemail) = LOWER(:email)
          AND account_archive.status = 'status.generic.ok'
          AND account.status = 'status.auth.ok'
      )
    )
),

ranked_milestones AS (
  SELECT
    *,
    ROW_NUMBER() OVER (
      ORDER BY
        CASE WHEN (
          SELECT archive.milestonesortorder = 'chronological'
          FROM archive
          WHERE archive.archiveid = :archiveId
        ) THEN "startDate" END ASC NULLS LAST,
        CASE WHEN (
          SELECT COALESCE(archive.milestonesortorder != 'chronological', TRUE)
          FROM archive
          WHERE archive.archiveid = :archiveId
        ) THEN "startDate" END DESC NULLS LAST,
        id::bigint ASC
    ) AS rank
  FROM all_milestones
),

cursor AS (
  SELECT rank
  FROM ranked_milestones
  WHERE id = :cursor
),

total_pages AS (
  SELECT
    CEILING(COUNT(*)::float / :pageSize) AS total_pages
  FROM all_milestones
)

SELECT
  ranked_milestones.id,
  ranked_milestones.title,
  ranked_milestones.description,
  ranked_milestones."startDate",
  ranked_milestones."endDate",
  ranked_milestones."createdAt",
  ranked_milestones."updatedAt",
  ranked_milestones.location,
  (SELECT total_pages.total_pages FROM total_pages) AS "totalPages"
FROM ranked_milestones
WHERE
  ranked_milestones.rank > COALESCE((SELECT cursor.rank FROM cursor), 0)
ORDER BY ranked_milestones.rank ASC
LIMIT :pageSize
