require "test_helper"
require "open3"
require "tmpdir"

class SureVersionTest < ActiveSupport::TestCase
  test "source checkouts without generated metadata have a valid development version" do
    path = Rails.root.join(".sure-version")
    Rails.root.stubs(:join).with(".sure-version").returns(path)
    path.stubs(:read).raises(Errno::ENOENT)
    Sure.stubs(:commit_sha).returns("abc123def")
    assert_equal "0.0.0-dev.abc123def", Sure.version.to_s
    assert Sure.version.prerelease?
  end

  test "blank metadata preserves the commit and missing commits use unknown" do
    path = Rails.root.join(".sure-version")
    Rails.root.stubs(:join).with(".sure-version").returns(path)
    [ "", " \n" ].each do |content|
      path.stubs(:read).returns(content)
      Sure.stubs(:commit_sha).returns("123abc")
      assert_equal "0.0.0-dev.123abc", Sure.version.to_s
      Sure.stubs(:commit_sha).returns(nil)
      assert_equal "0.0.0-dev.unknown", Sure.version.to_s
    end
    path.stubs(:read).raises(Errno::ENOENT)
    assert_equal "0.0.0-dev.unknown", Sure.version.to_s
  end

  test "packaged applications report the generated release identity" do
    path = Rails.root.join(".sure-version")
    Rails.root.stubs(:join).with(".sure-version").returns(path)
    path.stubs(:read).returns("2026.10.28\n")
    assert_equal "2026.10.28", Sure.version.to_s
    assert_equal "v2026.10.28", Sure.version.to_release_tag
    assert_not Sure.version.prerelease?
  end

  test "commit_sha prefers GIT_COMMIT_SHA in non-production environments" do
    with_env_overrides("GIT_COMMIT_SHA" => "deadbeef1234", "BUILD_COMMIT_SHA" => "ignored999") do
      Open3.expects(:capture3).never
      assert_equal "deadbeef1234", Sure.commit_sha
    end
  end

  test "commit_sha returns nil without stderr noise when git worktree pointer is broken" do
    path = Rails.root.join(".sure-version")
    Rails.root.stubs(:join).with(".sure-version").returns(path)
    path.stubs(:read).raises(Errno::ENOENT)

    Dir.mktmpdir do |dir|
      File.write(File.join(dir, ".git"), "gitdir: /nonexistent/worktree/gitdir\n")

      with_env_overrides("GIT_COMMIT_SHA" => nil, "BUILD_COMMIT_SHA" => nil) do
        Dir.chdir(dir) do
          sha = nil
          version = nil
          _out, err = capture_subprocess_io do
            sha = Sure.commit_sha
            version = Sure.version.to_s
          end

          assert_nil sha
          assert_equal "0.0.0-dev.unknown", version
          assert_equal "", err
        end
      end
    end
  end

  test "commit_sha returns nil when git executable is missing" do
    with_env_overrides("GIT_COMMIT_SHA" => nil) do
      Open3.stubs(:capture3).raises(Errno::ENOENT)
      assert_nil Sure.commit_sha
    end
  end

  test "commit_sha preserves BUILD_COMMIT_SHA precedence in production" do
    Rails.env.stubs(:production?).returns(true)
    Open3.expects(:capture3).never

    with_env_overrides("BUILD_COMMIT_SHA" => "prodsha123", "GIT_COMMIT_SHA" => "gitsha456") do
      assert_equal "prodsha123", Sure.commit_sha
    end

    with_env_overrides("BUILD_COMMIT_SHA" => "", "GIT_COMMIT_SHA" => "gitsha456") do
      assert_equal "gitsha456", Sure.commit_sha
    end

    with_env_overrides("BUILD_COMMIT_SHA" => nil, "GIT_COMMIT_SHA" => nil) do
      assert_nil Sure.commit_sha
    end
  end
end
