import { Prisma } from "@prisma/client";
import { redactPublicPrice } from "./property-pricing";

export const publicAgencySelect = {
  id: true,
  name: true,
  address: true,
  description: true,
  logoUrl: true,
  publicPhone: true,
  publicEmail: true,
  websiteUrl: true,
  verificationStatus: true,
  partnershipStatus: true,
  _count: { select: { properties: true } },
} satisfies Prisma.AgencySelect;

export const publicAgentSelect = {
  id: true,
  photoUrl: true,
  verificationStatus: true,
  user: {
    select: {
      firstName: true,
      lastName: true,
      id: true,
      phone: true,
      email: true,
    },
  },
} satisfies Prisma.AgentProfileSelect;

export const propertyPublicInclude = {
  media: { orderBy: { order: "asc" as const } },
  translations: true,
  submissionAuthorization: {
    select: {
      declarationAccepted: true,
      addressVisibility: true,
      publicBuildingNameAllowed: true,
    },
  },
  agency: { select: publicAgencySelect },
  agent: { select: publicAgentSelect },
} satisfies Prisma.PropertyInclude;

export const propertyAccessInclude = {
  owner: {
    select: { userId: true },
  },
  agent: {
    select: {
      userId: true,
      ...publicAgentSelect,
    },
  },
  agency: {
    select: {
      ...publicAgencySelect,
      agents: {
        select: { userId: true },
      },
    },
  },
  media: {
    orderBy: { order: "asc" as const },
  },
  submissionAuthorization: {
    select: {
      declarationAccepted: true,
      addressVisibility: true,
      publicBuildingNameAllowed: true,
    },
  },
  translations: true,
} satisfies Prisma.PropertyInclude;

export type PropertyWithAccess = Prisma.PropertyGetPayload<{
  include: typeof propertyAccessInclude;
}>;

export function canManageProperty(
  property: PropertyWithAccess,
  userId: string,
): boolean {
  return (
    property.owner?.userId === userId ||
    property.agent?.userId === userId ||
    property.agency?.agents.some((agent) => agent.userId === userId) === true
  );
}

export function withoutAccessRelations(property: PropertyWithAccess) {
  const { owner: _owner, agent, agency, ...result } = property;
  const { userId: _agentUserId, ...publicAgent } = agent ?? {};
  const { agents: _agencyAgents, ...publicAgency } = agency ?? {};
  return {
    ...result,
    agent: agent ? publicAgent : null,
    agency: agency ? publicAgency : null,
  };
}

export function toPublicProperty<T extends Record<string, any>>(
  property: T,
  language?: string | number,
): T {
  const requestedLanguage = typeof language === "string" ? language : "fr";
  const translations = Array.isArray((property as any).translations) ? (property as any).translations : [];
  const translation = translations.find((entry: any) => entry.language === requestedLanguage);
  const {
    translations: _translations,
    submissionAuthorization,
    ...withoutTranslations
  } = property as any;
  const localized = translation
    ? { ...withoutTranslations, title: translation.title, description: translation.description ?? property.description }
    : withoutTranslations;
  const publicBuildingNameAllowed =
    submissionAuthorization?.publicBuildingNameAllowed === true;
  const result = {
    ...redactPublicPrice(localized),
    ...(localized.buildingName !== undefined
      ? { buildingName: publicBuildingNameAllowed ? localized.buildingName : null }
      : {}),
  };

  if (submissionAuthorization?.addressVisibility === "CONFIDENTIAL") {
    return {
      ...result,
      commune: null,
      neighborhood: null,
      avenue: null,
      landmark: null,
      latitude: null,
      longitude: null,
    } as T;
  }

  if (
    submissionAuthorization?.addressVisibility === "NEIGHBORHOOD_ONLY" ||
    (submissionAuthorization == null && localized.exactLocationConsent === false)
  ) {
    return {
      ...result,
      avenue: null,
      landmark: null,
      latitude: null,
      longitude: null,
    } as T;
  }

  return result as T;
}
