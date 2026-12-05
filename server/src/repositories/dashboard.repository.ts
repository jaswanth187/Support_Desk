import { performance } from "node:perf_hooks";
import {
  Prisma,
  UserRole,
} from "../../generate/prisma/client.js";

import prisma from "../config/prisma.js";
import { getRequestId } from "../utils/request-context.js";

const measureQuery = async <T>(
  operation: string,
  query: () => Promise<T>
): Promise<T> => {
  const startedAt = performance.now();

  try {
    return await query();
  } finally {
    console.log({
      event: "dashboard.transaction.operation_wait",
      requestId: getRequestId(),
      operation,
      timestamp: new Date().toISOString(),
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
    });
  }
};

export const getDashboardData = async (
  userId: string,
  role: UserRole
) => {
  const where: Prisma.TicketWhereInput =
    role === "CUSTOMER"
      ? { customerId: userId }
      : role === "AGENT"
        ? { assignedAgentId: userId }
        : {};

  const transactionStartedAt = performance.now();

  try {
    return await prisma.$transaction(
    async (tx) => {
      const [
        totalTickets,
        statusBreakdown,
        priorityBreakdown,
        recentTickets,
      ] = await Promise.all([
        measureQuery("dashboard.ticket.count", () => tx.ticket.count({ where })),

        measureQuery("dashboard.ticket.groupBy.status", () => tx.ticket.groupBy({
          by: ["status"],
          where,
          _count: {
            _all: true,
          },
        })),

        measureQuery("dashboard.ticket.groupBy.priority", () => tx.ticket.groupBy({
          by: ["priority"],
          where,
          _count: {
            _all: true,
          },
        })),

        measureQuery("dashboard.ticket.findMany.recent", () => tx.ticket.findMany({
          where,
          take: 5,
          orderBy: {
            createdAt: "desc",
          },
          select: {
            id: true,
            ticketNumber: true,
            title: true,
            status: true,
            priority: true,
            createdAt: true,
            customer: {
              select: {
                id: true,
                name: true,
              },
            },
            assignedAgent: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        })),
      ]);

      let agentWorkloads = undefined;

      if (role === "ADMIN") {
        agentWorkloads = await measureQuery("dashboard.user.findMany.workloads", () => tx.user.findMany({
          where: {
            role: "AGENT",
          },
          select: {
            id: true,
            name: true,
            email: true,
            _count: {
              select: {
                assignedTickets: true,
              },
            },
          },
          orderBy: {
            name: "asc",
          },
        }));
      }

      return {
        totalTickets,

        statusBreakdown: statusBreakdown.map((item) => ({
          status: item.status,
          count: item._count._all,
        })),

        priorityBreakdown: priorityBreakdown.map((item) => ({
          priority: item.priority,
          count: item._count._all,
        })),

        recentTickets,

        ...(role === "ADMIN" && {
          agentWorkloads: agentWorkloads?.map((agent) => ({
            id: agent.id,
            name: agent.name,
            email: agent.email,
            assignedTickets: agent._count.assignedTickets,
          })),
        }),
      };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    }
    );
  } finally {
    console.log({
      event: "dashboard.transaction.total",
      requestId: getRequestId(),
      role,
      durationMs: Number((performance.now() - transactionStartedAt).toFixed(2)),
    });
  }
};