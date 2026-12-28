# Validates _data/providers.yml, _data/provider_categories.yml, and _providers/*.md.
# Run: ruby scripts/validate-providers.rb
require "set"
require "uri"
require "yaml"

root = File.expand_path("..", __dir__)
providers = YAML.safe_load_file(File.join(root, "_data/providers.yml"))
categories = YAML.safe_load_file(File.join(root, "_data/provider_categories.yml"))
errors = []

category_slugs = categories.map { |c| c.fetch("slug") }.to_set
tri_fields = %w[http2 http3 ipv6 tls free_tier purge image_optimization api account_specific]
required = %w[slug name website category status summary description coverage cache pricing_model faq related]
url_fields = %w[website pricing_url docs_url integration_docs_url api_url]
statuses = Set["operational", "discontinued"]
builder_kinds = Set["npm", "gh", "cdnjs"]
slugs = providers.map { |p| p["slug"] }

def https_url?(value)
  uri = URI.parse(value.to_s)
  uri.is_a?(URI::HTTPS) && !uri.host.to_s.empty?
rescue URI::InvalidURIError
  false
end

dupes = slugs.group_by(&:itself).select { |_, v| v.size > 1 }.keys
errors << "Duplicate provider slugs: #{dupes.join(', ')}" if dupes.any?

providers.each do |p|
  name = p["slug"] || p["name"] || "unnamed"
  required.each { |f| errors << "#{name}: missing #{f}" if p[f].nil? || (p[f].respond_to?(:empty?) && p[f].empty? && f != "related") }
  errors << "#{name}: slug must be lowercase kebab-case" unless p["slug"].to_s.match?(/\A[a-z0-9]+(-[a-z0-9]+)*\z/)
  errors << "#{name}: unknown category #{p['category']}" unless category_slugs.include?(p["category"])
  errors << "#{name}: invalid status #{p['status']}" unless statuses.include?(p["status"])
  tri_fields.each do |f|
    errors << "#{name}: #{f} must be present" unless p.key?(f)
    errors << "#{name}: #{f} must be true, false, or null" unless [true, false, nil].include?(p[f])
  end
  url_fields.each do |f|
    next if p[f].nil?
    errors << "#{name}: #{f} must be an absolute https URL" unless https_url?(p[f])
  end
  %w[features protocols security integration].each do |f|
    errors << "#{name}: #{f} must be a list" unless p[f].nil? || p[f].is_a?(Array)
  end
  errors << "#{name}: summary must be 160 characters or fewer for meta descriptions" if p["summary"].to_s.length > 160
  errors << "#{name}: summary should be at least 50 characters" if p["summary"].to_s.length < 50
  Array(p["related"]).each { |r| errors << "#{name}: related provider #{r} does not exist" unless slugs.include?(r) }
  errors << "#{name}: cannot relate to itself" if Array(p["related"]).include?(p["slug"])
  Array(p["faq"]).each { |f| errors << "#{name}: FAQ entries need q and a" unless f.is_a?(Hash) && f["q"].to_s != "" && f["a"].to_s != "" }

  if p["status"] == "discontinued"
    errors << "#{name}: discontinued providers need status_note" if p["status_note"].to_s.empty?
    errors << "#{name}: discontinued providers must not list integration steps" if Array(p["integration"]).any?
    errors << "#{name}: discontinued providers must not claim capabilities" if tri_fields.reject { |f| f == "account_specific" }.any? { |f| p[f] == true }
    errors << "#{name}: discontinued providers must not appear in the URL builder" if p["url_builder"]
  else
    errors << "#{name}: operational providers need integration steps" if Array(p["integration"]).empty?
    errors << "#{name}: operational providers need docs_url" if p["docs_url"].nil?
  end

  if p["url_builder"]
    errors << "#{name}: url_builder is only for providers with public URLs (account_specific: false)" unless p["account_specific"] == false
    Array(p["url_builder"]).each do |u|
      errors << "#{name}: url_builder kind #{u['kind']} is not supported" unless builder_kinds.include?(u["kind"])
      errors << "#{name}: url_builder base must be https and end with /" unless https_url?(u["base"]) && u["base"].end_with?("/")
    end
  elsif p["account_specific"] == false
    errors << "#{name}: public providers need url_builder entries"
  end

  if p["example"]
    %w[title lang code].each { |f| errors << "#{name}: example.#{f} is required" if p["example"][f].to_s.strip.empty? }
    errors << "#{name}: example must not contain literal secrets" if p["example"]["code"].to_s.match?(/(api[_-]?key|token|secret)\s*[:=]\s*["']?[A-Za-z0-9]{16,}/i)
  end

  page = File.join(root, "_providers", "#{p['slug']}.md")
  if File.file?(page)
    front = YAML.safe_load(File.read(page)[/\A---\n(.*?)\n---/m, 1].to_s) || {}
    errors << "#{name}: _providers/#{p['slug']}.md slug mismatch" unless front["slug"] == p["slug"]
  else
    errors << "#{name}: missing _providers/#{p['slug']}.md"
  end
end

Dir[File.join(root, "_providers", "*.md")].each do |file|
  slug = File.basename(file, ".md")
  errors << "_providers/#{slug}.md has no matching entry in _data/providers.yml" unless slugs.include?(slug)
end

categories.each do |c|
  errors << "Category #{c['slug']} has no providers" unless providers.any? { |p| p["category"] == c["slug"] }
end

if errors.any?
  warn errors.join("\n")
  exit 1
end
puts "Provider validation passed: #{providers.size} providers, #{categories.size} categories."
