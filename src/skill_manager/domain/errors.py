class SkillManagerError(Exception):
    """Base exception for the package."""


class RegistryError(SkillManagerError):
    """Raised when the skill registry is malformed."""


class ManifestValidationError(RegistryError):
    """Raised when a manifest fails validation."""


class PromptRenderError(SkillManagerError):
    """Raised when a prompt cannot be rendered with the supplied context."""
