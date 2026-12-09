import type { FileType } from "@stela/permanent_models";
import type { PendingShare, ShareSummary } from "../share/models.js";
import type { Tag } from "../tag/models.js";
import type { Location, LocationInput } from "../location/models.js";
import type { AccessRole, ArchiveMembershipRole } from "../access/models.js";
import type { ShareAccessRolePair } from "../access/permission.js";

export interface ArchiveRecord {
	id: string;
	recordId: string;
	archiveId: string;
	displayName: string;
	archiveNumber?: string;
	description?: string;
	publicAt: string | null;
	downloadName?: string;
	uploadFileName: string;
	uploadAccountId: string;
	uploadPayerAccountId?: string;
	size: number;
	displayDate?: string;
	displayTime?: string;
	fileCreatedAt?: string;
	imageRatio?: number;
	thumbUrl200?: string;
	thumbUrl500?: string;
	thumbUrl1000?: string;
	thumbUrl2000?: string;
	status: RecordStatus;
	type: RecordType;
	createdAt: string;
	updatedAt?: string;
	altText?: string;
	files: ArchiveFile[];
	folderLinkId: string;
	folderLinkType: FolderLinkType;
	parentFolderId: string;
	parentFolderLinkId: string;
	parentFolderArchiveNumber: string;
	tags: Tag[];
	archiveArchiveNumber: string;
	shares: ShareSummary[] | null;
	pendingShares: PendingShare[] | null;
	location: Location;
	archive: {
		id: string;
		name?: string;
		archiveNumber: string;
	};
	shareLink?: {
		creatorAccount: {
			id: string;
			name: string;
		};
	};
	accessRole: ArchiveMembershipRole;
	accessCopyStatus: AccessCopyStatus | null;
	supportedFileType: boolean;
	thumbnailUrls: RecordThumbnailUrls;
	processingRetryAttempts: number;
}

export interface ArchiveRecordRow {
	id: string;
	recordId: string;
	archiveId: string;
	displayName: string;
	archiveNumber?: string;
	description?: string;
	publicAt: string | null;
	isPublic: boolean;
	downloadName?: string;
	uploadFileName: string;
	uploadAccountId: string;
	uploadPayerAccountId?: string;
	size?: string;
	displayDate?: string;
	fileCreatedAt?: string;
	imageRatio?: string;
	thumbUrl200?: string;
	thumbUrl500?: string;
	thumbUrl1000?: string;
	thumbUrl2000?: string;
	status: RecordStatus;
	type: RecordType;
	createdAt: string;
	updatedAt?: string;
	altText?: string;
	files: ArchiveFile[];
	folderLinkId: string;
	folderLinkType: FolderLinkType;
	parentFolderId: string;
	parentFolderLinkId: string;
	parentFolderArchiveNumber: string;
	tags: Tag[];
	archiveArchiveNumber: string;
	shares?: ShareSummary[];
	pendingShares: PendingShare[] | null;
	location: Location;
	archive: {
		id: string;
		name?: string;
		archiveNumber: string;
	};
	shareLink?: {
		creatorAccount: {
			id: string;
			name: string;
		};
	};
	archiveAccessRole: AccessRole | null;
	shareAccessRoles: ShareAccessRolePair[] | null;
	shareTokenGrantsAccess: boolean;
	accessCopyStatus: AccessCopyStatus | null;
	supportedFileType: boolean;
	thumbnailUrls: RecordThumbnailUrls;
	processingRetryAttempts: string;
}

export enum AccessCopyStatus {
	Ok = "ok",
	Processing = "processing",
	Failed = "failed",
}

export enum Thumbnail256Status {
	Ok = "ok",
	Processing = "processing",
	Failed = "failed",
}

export interface RecordThumbnailUrls {
	supported: boolean;
	width256Status: Thumbnail256Status | null;
	"200": string | null;
	"500": string | null;
	"1000": string | null;
	"2000": string | null;
	"256": string | null;
}

export interface ArchiveFile {
	fileId: string;
	size: number;
	format: FileFormat;
	type: FileType;
	fileUrl: string;
	downloadUrl: string;
	createdAt: Date;
	updatedAt: Date;
}

export interface GetRecordsResponse {
	items: ArchiveRecord[];
	pagination: {
		nextCursor: string | undefined;
		nextPage: string | undefined;
		totalPages: number;
	};
}

export interface PatchRecordRequest {
	locationId?: bigint | null;
	location?: LocationInput | null;
	description?: string | null;
	displayName?: string;
	displayTime?: string | null;
}

export interface CreateRecordCopyRequest {
	destinationFolderId: string;
}

export enum RecordStatus {
	Deleted = "status.generic.deleted",
	Error = "status.generic.error",
	ManualReview = "status.generic.manual_review",
	Ok = "status.generic.ok",
	Converting = "status.record.converting",
	NeedsConverting = "status.record.needs_converting",
	NeedsProcessing = "status.record.needs_processing",
	OnlyMeta = "status.record.only_meta",
	Processing = "status.record.processing",
	Reprocessing = "status.record.reprocessing",
	Uploaded = "status.record.uploaded",
}

export enum RecordType {
	Unknown = "type.record.unknown",
	Document = "type.record.document",
	Spreadsheet = "type.record.spreadsheet",
	Presentation = "type.record.presentation",
	Image = "type.record.image",
	GenealogyArchive = "Genealogy Archive",
	Archive = "type.record.archive",
	WebArchive = "type.record.web_archive",
	Video = "type.record.video",
	Audio = "type.record.audio",
	Genealogy = "Genealogy",
	Pdf = "type.record.pdf",
}

export enum FileFormat {
	Original = "file.format.original",
	Converted = "file.format.converted",
	ArchivematicaAccess = "file.format.archivematica.access",
}

enum FolderLinkType {
	FolderLinkPrivate = "type.folder_link.private",
	FolderPrivate = "type.folder.private",
	FolderRootApp = "type.folder.root.app",
	FolderLinkPublic = "type.folder_link.public",
	FolderLinkVault = "type.folder_link.vault",
	FolderLinkApp = "type.folder_link.app",
	FolderLinkShare = "type.folder_link.share",
	FolderLinkRootRoot = "type.folder_link.root.root",
	FolderLinkRootVault = "type.folder_link.root.vault",
	FolderLinkRootApp = "type.folder_link.root.app",
	FolderLinkRootShare = "type.folder_link.root.share",
	FolderLinkRootPrivate = "type.folder_link.root.private",
}
