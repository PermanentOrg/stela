INSERT INTO
archive (archiveid, archivenbr, payeraccountid, public, type, thumburl200)
VALUES
(1, '0001-0001', 2, false, 'type.archive.person', null);

INSERT INTO archive (
  archiveid,
  archivenbr,
  payeraccountid,
  public,
  type,
  thumburl200,
  thumburl500,
  thumburl1000,
  thumburl2000,
  thumbnail256,
  thumbnail256cloudpath,
  thumbdt
)
VALUES
(
  2,
  '0002-0000',
  2,
  false,
  'type.archive.person',
  'https://testcdn.permanent.org/0002-0000.thumb.w200?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0002-0000.thumb.w500?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0002-0000.thumb.w1000?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0002-0000.thumb.w2000?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0002-0000.thumb.w256?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  '0002-0000.thumb.w256',
  CURRENT_TIMESTAMP
),
(
  3,
  '0003-0000',
  2,
  false,
  'type.archive.person',
  'https://testcdn.permanent.org/0003-0000.thumb.w200?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0003-0000.thumb.w500?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0003-0000.thumb.w1000?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0003-0000.thumb.w2000?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  'https://testcdn.permanent.org/0003-0000.thumb.w256?Expires=1757200649&Policy=test-policy&Signature=test-signature&Key-Pair-Id=test-key-pair',
  '0003-0000.thumb.w256',
  CURRENT_TIMESTAMP + '2 months'::INTERVAL
),
(
  4,
  '0004-0000',
  2,
  false,
  'type.archive.person',
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  CURRENT_TIMESTAMP
);
