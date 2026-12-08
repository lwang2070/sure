require "open3"

module Sure
  class << self
    def version
      Calver.new(version_string)
    end

    def commit_sha
      if Rails.env.production?
        ENV["BUILD_COMMIT_SHA"].to_s.strip.presence || ENV["GIT_COMMIT_SHA"].to_s.strip.presence
      else
        ENV["GIT_COMMIT_SHA"].to_s.strip.presence || git_commit_sha
      end
    end

    private
      def git_commit_sha
        stdout, _stderr, status = Open3.capture3("git", "rev-parse", "HEAD")
        return nil unless status.success?

        stdout.strip.presence
      rescue Errno::ENOENT
        nil
      end

      def version_string
        stripped_content = Rails.root.join(".sure-version").read.strip
        stripped_content.presence || "0.0.0-dev.#{commit_sha.presence || 'unknown'}"
      rescue Errno::ENOENT
        "0.0.0-dev.#{commit_sha.presence || 'unknown'}"
      end
  end
end
