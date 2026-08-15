import { NotFoundException } from "@nestjs/common";
import { AppointmentStatus } from "@prisma/client";
import { AppointmentsService } from "../src/modules/appointments/appointments.service";

describe("AppointmentsService", () => {
  let service: AppointmentsService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      appointment: {
        count: jest.fn(),
        findMany: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      user: { findFirst: jest.fn() },
    };
    service = new AppointmentsService(prisma);
  });

  it("lists only appointments owned by the authenticated client", async () => {
    prisma.appointment.findMany.mockResolvedValue([]);
    await service.findForClient("user-1");
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { clientId: "user-1" } }),
    );
  });

  it("lists all visit requests for administration", async () => {
    prisma.appointment.findMany.mockResolvedValue([{ id: "appointment-1" }]);
    prisma.appointment.count.mockResolvedValueOnce(1).mockResolvedValueOnce(1);

    await expect(service.findAllForAdmin()).resolves.toEqual({
      items: [{ id: "appointment-1" }],
      total: 1,
      requested: 1,
    });
    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { createdAt: "desc" } }),
    );
  });

  it("lists only visit requests assigned to the CRM member", async () => {
    prisma.appointment.findMany.mockResolvedValue([]);

    await service.findForCrmMember("staff-1");

    expect(prisma.appointment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ assignedInternalUserId: "staff-1" }),
      }),
    );
  });

  it("does not update an unknown visit request from administration", async () => {
    prisma.appointment.findUnique.mockResolvedValue(null);

    await expect(
      service.updateForAdmin("missing", {
        status: AppointmentStatus.CONFIRMED,
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it("does not allow cancelling another user's appointment", async () => {
    prisma.appointment.findFirst.mockResolvedValue(null);
    await expect(service.cancel("user-1", "appointment-2")).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: { id: "appointment-2", clientId: "user-1" },
    });
  });

  it("assigns a visit request to an active CRM member", async () => {
    prisma.appointment.findUnique.mockResolvedValue({
      id: "appointment-1",
      requestedSlot: new Date("2026-08-20T10:00:00Z"),
      confirmedSlot: null,
    });
    prisma.user.findFirst.mockResolvedValue({ id: "staff-1" });
    prisma.appointment.update.mockResolvedValue({ id: "appointment-1" });

    await service.updateForAdmin("appointment-1", {
      status: AppointmentStatus.REQUESTED,
      assignedInternalUserId: "staff-1",
    });

    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ assignedInternalUserId: "staff-1" }),
      }),
    );
  });

  it("confirms a visit assigned to the current CRM member", async () => {
    const requestedSlot = new Date("2026-08-20T10:00:00Z");
    prisma.appointment.findFirst.mockResolvedValue({
      id: "appointment-1",
      assignedInternalUserId: "staff-1",
      requestedSlot,
      confirmedSlot: null,
    });
    prisma.appointment.update.mockResolvedValue({ id: "appointment-1" });

    await service.confirmForCrmMember("staff-1", "appointment-1");

    expect(prisma.appointment.findFirst).toHaveBeenCalledWith({
      where: expect.objectContaining({
        id: "appointment-1",
        assignedInternalUserId: "staff-1",
      }),
    });
    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: AppointmentStatus.CONFIRMED,
          confirmedSlot: requestedSlot,
        }),
      }),
    );
  });

  it("cancels a requested appointment", async () => {
    prisma.appointment.findFirst.mockResolvedValue({
      id: "appointment-1",
      clientId: "user-1",
      status: AppointmentStatus.REQUESTED,
    });
    prisma.appointment.update.mockResolvedValue({
      id: "appointment-1",
      status: AppointmentStatus.CANCELLED,
    });

    await service.cancel("user-1", "appointment-1");
    expect(prisma.appointment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "appointment-1" },
        data: { status: AppointmentStatus.CANCELLED },
      }),
    );
  });
});
