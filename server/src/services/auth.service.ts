import { performance } from "node:perf_hooks";
import { getRequestId } from "../utils/request-context";
import type {
    ChangePasswordInput,
    LoginInput,
    RegisterInput,
    UpdateProfileInput,
} from "../validators/auth.validator"
import { findUserByEmail, createUser, createRefreshToken, findRefreshToken, rotateRefreshToken, revokeAllRefreshTokens, findUserById, findUserForRefresh, revokeRefreshTokenForUser, updateUserPasswordAndRevokeSessions, updateUserProfile } from "../repositories/auth.repository"
import { hashPassword, comparePassword } from "../utils/password"
import { AppError } from "../utils/app-error"
import { generateAccessToken, generateRefreshToken, getRefreshTokenExpiry, hashRefreshToken } from "../utils/token"
const measureLoginStep = async <T>(
    step: string,
    operation: () => Promise<T>
): Promise<T> => {
    const startedAt = performance.now();

    try {
        return await operation();
    } finally {
        console.log({
            event: "auth.login.step",
            requestId: getRequestId(),
            step,
            durationMs: Number((performance.now() - startedAt).toFixed(2)),
        });
    }
};

export const loginUser = async (input: LoginInput) => {
    const totalStartedAt = performance.now();

    try {
        const user = await measureLoginStep(
            "find_user",
            () => findUserByEmail(input.email)
        );

        if (!user) {
            throw new AppError(401, "Invalid email or password");
        }

        const isPasswordValid = await measureLoginStep(
            "compare_password",
            () => comparePassword(input.password, user.password)
        );

        if (!isPasswordValid) {
            throw new AppError(401, "Invalid email or password");
        }

        if (user.role === "AGENT" && !user.isActive) {
            throw new AppError(403, "Your account has been deactivated. Contact an administrator.");
        }

        const accessToken = generateAccessToken(user);
        const refreshToken = generateRefreshToken();

        await measureLoginStep(
            "create_refresh_token",
            () => createRefreshToken({
                tokenHash: hashRefreshToken(refreshToken),
                userId: user.id,
                expiresAt: getRefreshTokenExpiry(),
            })
        );

        return {
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            },
            accessToken,
            refreshToken,
        };
    } finally {
        console.log({
            event: "auth.login.total",
            requestId: getRequestId(),
            durationMs: Number((performance.now() - totalStartedAt).toFixed(2)),
        });
    }
}
export const registerUser = async (input: RegisterInput) => {
    const existingUser = await findUserByEmail(input.email)

    if (existingUser) {
        throw new AppError(409, "Email is already registerd")
    }

    const hashedPassword = await hashPassword(input.password)

    const user = await createUser({
        name: input.name,
        email: input.email,
        password: hashedPassword,
    })

    return user;
}

export const getCurrentUser = async (userId: string) => {
    const user = await findUserById(userId);

    if (!user) {
        throw new AppError(404, "User Not found")
    }

    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
    }
}

export const updateCurrentUserProfile = async (
    userId: string,
    input: UpdateProfileInput
) => {
    return updateUserProfile(userId, input);
}

export const changeCurrentUserPassword = async (
    userId: string,
    input: ChangePasswordInput
) => {
    const user = await findUserById(userId);

    if (!user) {
        throw new AppError(404, "User not found");
    }

    const isCurrentPasswordValid = await comparePassword(
        input.currentPassword,
        user.password
    );

    if (!isCurrentPasswordValid) {
        throw new AppError(400, "Current password is incorrect");
    }

    const isSamePassword = await comparePassword(
        input.newPassword,
        user.password
    );

    if (isSamePassword) {
        throw new AppError(400, "New password must be different from current password");
    }

    const hashedPassword = await hashPassword(input.newPassword);

    await updateUserPasswordAndRevokeSessions(userId, hashedPassword);
}

const measureRefreshStep = async <T>(
    step: string,
    operation: () => Promise<T>
): Promise<T> => {
    const startedAt = performance.now();

    try {
        return await operation();
    } finally {
        console.log({
            event: "auth.refresh.step",
            requestId: getRequestId(),
            step,
            durationMs: Number((performance.now() - startedAt).toFixed(2)),
        });
    }
};

export const refreshUserSession = async (rawToken: string) => {
    const totalStartedAt = performance.now();

    try {
        const tokenHash = hashRefreshToken(rawToken);

        const storedToken = await measureRefreshStep(
            "find_refresh_token",
            () => findRefreshToken(tokenHash)
        );

        if (!storedToken) {
            throw new AppError(401, "Invalid refresh token");
        }

        if (storedToken.revokedAt) {
            await measureRefreshStep(
                "revoke_reused_token_sessions",
                () => revokeAllRefreshTokens(storedToken.userId)
            );
            throw new AppError(401, "Refresh token reuse detected. Please login again");
        }

        if (storedToken.expiresAt <= new Date()) {
            throw new AppError(401, "Refresh token has expired");
        }

        const user = await measureRefreshStep(
            "find_refresh_user",
            () => findUserForRefresh(storedToken.userId)
        );

        if (!user) {
            throw new AppError(401, "Invalid refresh token");
        }

        if (user.role === "AGENT" && !user.isActive) {
            await measureRefreshStep(
                "revoke_deactivated_agent_sessions",
                () => revokeAllRefreshTokens(user.id)
            );
            throw new AppError(403, "Your account has been deactivated. Contact an administrator.");
        }

        const newRefreshToken = generateRefreshToken();

        const rotated = await measureRefreshStep(
            "rotate_refresh_token",
            () => rotateRefreshToken({
                tokenId: storedToken.id,
                userId: storedToken.userId,
                newTokenHash: hashRefreshToken(newRefreshToken),
                expiresAt: getRefreshTokenExpiry(),
            })
        );

        if (!rotated) {
            throw new AppError(401, "Refresh token is no longer valid");
        }

        const accessToken = generateAccessToken(user);

        return {
            accessToken,
            refreshToken: newRefreshToken,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
                createdAt: user.createdAt,
                updatedAt: user.updatedAt,
            },
        };
    } finally {
        console.log({
            event: "auth.refresh.total",
            requestId: getRequestId(),
            durationMs: Number((performance.now() - totalStartedAt).toFixed(2)),
        });
    }
};

export const logoutUser = async (rawToken: string | undefined, userId: string) => {
    if (!rawToken) {
        return
    }

    const tokenHash = hashRefreshToken(rawToken)
    await revokeRefreshTokenForUser(tokenHash, userId);
}
