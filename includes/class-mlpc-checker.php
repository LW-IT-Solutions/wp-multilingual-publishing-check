<?php
/**
 * Read-only checks on Polylang translation groups, plus one confirmed write: linking two translations.
 *
 * @package MultilingualPublishingCheck
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/** Translation checks with explicit scope and bounded work per batch. */
class MLPC_Checker {
	/** Content items per batch. */
	const BATCH = 10;

	/** Anchors checked per content item. */
	const LINKS = 100;

	/** Candidates shown per missing language. */
	const SUGGESTIONS = 3;

	/** Resolved link targets of the current request.
	 * @var array
	 */
	private static $targets = array();

	/** Whether the Polylang functions this plugin uses are available.
	 * @return bool
	 */
	public static function available() {
		foreach ( array( 'pll_languages_list', 'pll_get_post_language', 'pll_get_post_translations', 'pll_get_post', 'pll_save_post_translations', 'pll_is_translated_post_type', 'pll_home_url' ) as $function ) {
			if ( ! function_exists( $function ) ) {
				return false;
			}
		}
		return true;
	}

	/** Site languages in Polylang order.
	 * @return array Slug => name.
	 */
	public static function languages() {
		$slugs = pll_languages_list( array( 'fields' => 'slug' ) );
		$names = pll_languages_list( array( 'fields' => 'name' ) );
		if ( ! is_array( $slugs ) || ! $slugs ) {
			return array();
		}
		return ( is_array( $names ) && count( $names ) === count( $slugs ) ) ? array_combine( $slugs, $names ) : array_combine( $slugs, $slugs );
	}

	/** Public post types that Polylang translates.
	 * @return array Post type names.
	 */
	public static function post_types() {
		$types = array();
		foreach ( get_post_types( array( 'public' => true ), 'names' ) as $type ) {
			if ( 'attachment' !== $type && pll_is_translated_post_type( $type ) ) {
				$types[] = $type;
			}
		}
		return $types;
	}

	/** Statuses included in a scan.
	 * @return array
	 */
	private static function statuses() {
		return array( 'publish', 'future', 'draft', 'pending', 'private' );
	}

	/** Inspect one batch of content items.
	 * @param string $type Post type.
	 * @param int    $page Batch number, starting at 1.
	 * @return array Report data.
	 */
	public static function batch( $type, $page ) {
		$query     = new WP_Query(
			array(
				'post_type'              => $type,
				'post_status'            => self::statuses(),
				'posts_per_page'         => self::BATCH + 1,
				'offset'                 => ( $page - 1 ) * self::BATCH,
				'orderby'                => 'ID',
				'order'                  => 'ASC',
				'no_found_rows'          => true,
				'ignore_sticky_posts'    => true,
				'lang'                   => '',
				'update_post_term_cache' => false,
			)
		);
		$languages = self::languages();
		$rows      = array();
		$count     = 0;
		$links     = 0;
		$langs     = array();
		foreach ( $languages as $slug => $name ) {
			$langs[ $slug ] = array(
				'name'      => (string) $name,
				'published' => 0,
				'pending'   => 0,
				'missing'   => 0,
			);
		}
		foreach ( array_slice( $query->posts, 0, self::BATCH ) as $post ) {
			if ( ! current_user_can( 'edit_post', $post->ID ) ) {
				continue;
			}
			++$count;
			$lang = pll_get_post_language( $post->ID, 'slug' );
			if ( ! $lang ) {
				$rows[] = self::row( $post, $languages, 'nolang', __( 'No language assigned. This item cannot be linked to translations or shown in a language switcher.', 'multilingual-publishing-check' ) );
				continue;
			}
			$group = self::group( $post->ID, $lang );
			if ( self::anchor( $group ) === $post->ID ) {
				$rows = array_merge( $rows, self::group_rows( $group, $languages ) );
				// Per language: is this group published, not yet published or missing there?
				foreach ( self::coverage( $group, $languages ) as $state ) {
					$key = 'publish' === $state['state'] ? 'published' : ( 'missing' === $state['state'] ? 'missing' : 'pending' );
					if ( isset( $langs[ $state['slug'] ] ) ) {
						++$langs[ $state['slug'] ][ $key ];
					}
				}
			}
			$result = self::link_rows( $post, $lang, $languages );
			$links += $result['links'];
			$rows   = array_merge( $rows, $result['rows'] );
		}
		$total = 0;
		if ( 1 === $page ) {
			// Number of items of this type, for the progress of "Scan all items"; only counted with the first batch.
			$all   = new WP_Query(
				array(
					'post_type'              => $type,
					'post_status'            => self::statuses(),
					'posts_per_page'         => 1,
					'fields'                 => 'ids',
					'lang'                   => '',
					'update_post_meta_cache' => false,
					'update_post_term_cache' => false,
				)
			);
			$total = (int) $all->found_posts;
		}
		return array(
			'batch' => $page,
			'posts' => $count,
			'links' => $links,
			'more'  => count( $query->posts ) > self::BATCH,
			'rows'  => $rows,
			'langs' => $langs,
			'total' => $total,
		);
	}

	/** Existing members of a translation group.
	 * @param int    $id   Post ID.
	 * @param string $lang Language of the post.
	 * @return array Language slug => WP_Post.
	 */
	private static function group( $id, $lang ) {
		$group = array();
		$ids   = pll_get_post_translations( $id );
		$ids   = is_array( $ids ) ? $ids : array();
		$ids[ $lang ] = $id;
		foreach ( $ids as $slug => $member ) {
			$post = get_post( (int) $member );
			if ( $post ) {
				$group[ $slug ] = $post;
			}
		}
		return $group;
	}

	/** The member that reports group findings, so that each group is reported once.
	 * @param array $group Group members.
	 * @return int Lowest ID among the scanned statuses.
	 */
	private static function anchor( $group ) {
		$anchor = 0;
		foreach ( $group as $post ) {
			if ( in_array( $post->post_status, self::statuses(), true ) && ( ! $anchor || $post->ID < $anchor ) ) {
				$anchor = $post->ID;
			}
		}
		return $anchor;
	}

	/** Missing and unpublished translations of a group with at least one published member.
	 * @param array $group     Group members.
	 * @param array $languages Site languages.
	 * @return array Rows.
	 */
	private static function group_rows( $group, $languages ) {
		$reference = null;
		foreach ( $languages as $slug => $name ) {
			if ( isset( $group[ $slug ] ) && 'publish' === $group[ $slug ]->post_status ) {
				$reference = $slug;
				break;
			}
		}
		if ( null === $reference ) {
			return array();
		}
		$coverage = self::coverage( $group, $languages );
		$rows     = array();
		foreach ( $group as $slug => $post ) {
			if ( 'publish' !== $post->post_status ) {
				$rows[] = self::row(
					$post,
					$languages,
					'status',
					/* translators: 1: language of the published version, 2: status of this translation such as "a draft". */
					sprintf( __( 'Published in %1$s, but this translation is %2$s.', 'multilingual-publishing-check' ), self::name( $reference, $languages ), self::status( $post ) ),
					array( 'coverage' => $coverage )
				);
			}
		}
		$missing = array_diff_key( $languages, $group );
		if ( $missing ) {
			$row = self::row(
				$group[ $reference ],
				$languages,
				'missing',
				/* translators: %s: comma-separated language names. */
				sprintf( __( 'Published, but there is no linked translation in: %s.', 'multilingual-publishing-check' ), implode( ', ', $missing ) ),
				array( 'coverage' => $coverage )
			);
			foreach ( array_keys( $missing ) as $slug ) {
				$row['candidates'] = array_merge( $row['candidates'], self::candidates( $group[ $reference ], $group, $slug, $languages ) );
			}
			$rows[] = $row;
		}
		return $rows;
	}

	/** State of each site language in a group, for the overview of the row.
	 * @param array $group     Group members.
	 * @param array $languages Site languages.
	 * @return array List of slug, name and state (publish, future, draft, pending, private, trash, other or missing).
	 */
	private static function coverage( $group, $languages ) {
		$list = array();
		foreach ( $languages as $slug => $name ) {
			$state = 'missing';
			if ( isset( $group[ $slug ] ) ) {
				$state = in_array( $group[ $slug ]->post_status, array( 'publish', 'future', 'draft', 'pending', 'private', 'trash' ), true ) ? $group[ $slug ]->post_status : 'other';
			}
			$list[] = array(
				'slug'  => (string) $slug,
				'name'  => (string) $name,
				'state' => $state,
				'label' => 'missing' === $state ? __( 'missing', 'multilingual-publishing-check' ) : self::status( $group[ $slug ] ),
			);
		}
		return $list;
	}

	/** Content in another language that may be the lost translation of a group.
	 * @param WP_Post $reference Published group member.
	 * @param array   $group     Group members.
	 * @param string  $slug      Missing language.
	 * @param array   $languages Site languages.
	 * @return array Candidates, best first.
	 */
	private static function candidates( $reference, $group, $slug, $languages ) {
		$time  = strtotime( $reference->post_date );
		$query = new WP_Query(
			array(
				'post_type'      => $reference->post_type,
				'post_status'    => self::statuses(),
				'lang'           => $slug,
				'posts_per_page' => 30,
				'no_found_rows'  => true,
				'orderby'        => 'date',
				'order'          => 'ASC',
				'date_query'     => array(
					array(
						'after'     => gmdate( 'Y-m-d H:i:s', $time - 7 * DAY_IN_SECONDS ),
						'before'    => gmdate( 'Y-m-d H:i:s', $time + 7 * DAY_IN_SECONDS ),
						'inclusive' => true,
					),
				),
			)
		);
		$thumb  = (int) get_post_thumbnail_id( $reference );
		$digits = self::numbers( $reference->post_title );
		$found  = array();
		foreach ( $query->posts as $post ) {
			if ( pll_get_post_language( $post->ID, 'slug' ) !== $slug || ! current_user_can( 'edit_post', $post->ID ) ) {
				continue;
			}
			$other = self::group( $post->ID, $slug );
			if ( array_intersect_key( $other, $group ) ) {
				continue;
			}
			$distance = abs( strtotime( $post->post_date ) - $time );
			$score    = $distance <= DAY_IN_SECONDS ? 2 : 1;
			$reasons  = array( $distance <= DAY_IN_SECONDS ? __( 'date within one day', 'multilingual-publishing-check' ) : __( 'date within seven days', 'multilingual-publishing-check' ) );
			$points   = array( $score );
			if ( self::same_image( $thumb, (int) get_post_thumbnail_id( $post ) ) ) {
				$score    += 3;
				$reasons[] = __( 'same featured image', 'multilingual-publishing-check' );
				$points[]  = 3;
			}
			if ( $digits && array_intersect( $digits, self::numbers( $post->post_title ) ) ) {
				++$score;
				$reasons[] = __( 'same number in the title', 'multilingual-publishing-check' );
				$points[]  = 1;
			}
			$found[] = array(
				'match'     => $score,
				'score'     => $score,
				'distance'  => $distance,
				'source'    => $reference->ID,
				'id'        => $post->ID,
				'lang'      => self::name( $slug, $languages ),
				'lang_slug' => (string) $slug,
				'title'     => self::title( $post ),
				'status'    => self::status( $post ),
				'edit'      => (string) get_edit_post_link( $post->ID, 'raw' ),
				'reasons'   => $reasons,
				'points'    => $points,
			);
		}
		usort(
			$found,
			function ( $a, $b ) {
				return $b['score'] === $a['score'] ? $a['distance'] - $b['distance'] : $b['score'] - $a['score'];
			}
		);
		return array_map(
			function ( $candidate ) {
				unset( $candidate['score'], $candidate['distance'] );
				return $candidate;
			},
			array_slice( $found, 0, self::SUGGESTIONS )
		);
	}

	/** Links from a post to another language version when a translation in the post's own language is published.
	 * @param WP_Post $post      Content item.
	 * @param string  $lang      Its language.
	 * @param array   $languages Site languages.
	 * @return array Rows and anchor count.
	 */
	private static function link_rows( $post, $lang, $languages ) {
		$rows      = array();
		$count     = 0;
		$processor = new WP_HTML_Tag_Processor( $post->post_content );
		while ( $processor->next_tag( 'A' ) ) {
			if ( $count >= self::LINKS ) {
				/* translators: %d: number of links. */
				$rows[] = self::row( $post, $languages, 'limit', sprintf( __( 'Only the first %d links of this item were checked.', 'multilingual-publishing-check' ), self::LINKS ) );
				break;
			}
			++$count;
			$href   = $processor->get_attribute( 'href' );
			$target = is_string( $href ) ? self::resolve( $href ) : 0;
			if ( ! $target || $target === $post->ID ) {
				continue;
			}
			$target_lang = pll_get_post_language( $target, 'slug' );
			if ( ! $target_lang || $target_lang === $lang ) {
				continue;
			}
			$translation = (int) pll_get_post( $target, $lang );
			if ( ! $translation || 'publish' !== get_post_status( $translation ) ) {
				continue;
			}
			$rows[] = self::row(
				$post,
				$languages,
				'wronglang',
				sprintf(
					/* translators: 1: link position, 2: language of the link target, 3: its title, 4: language of this item. */
					__( 'Link %1$d points to “%3$s” (%2$s), although the translation in %4$s is published.', 'multilingual-publishing-check' ),
					$count,
					self::name( $target_lang, $languages ),
					self::title( get_post( $target ) ),
					self::name( $lang, $languages )
				),
				array(
					'fix_url'   => (string) get_permalink( $translation ),
					'fix_title' => self::title( get_post( $translation ) ),
					'fix_lang'  => (string) $lang,
					'link_url'  => mb_substr( (string) $href, 0, 500 ),
					'link_lang' => (string) $target_lang,
				)
			);
		}
		return array(
			'rows'  => $rows,
			'links' => $count,
		);
	}

	/** Post ID behind a link to this site, without requesting the URL.
	 * @param string $href Link target as stored.
	 * @return int Post ID or 0.
	 */
	private static function resolve( $href ) {
		$href = trim( $href );
		if ( '' === $href || '#' === $href[0] ) {
			return 0;
		}
		$parts = wp_parse_url( $href );
		if ( false === $parts || ( isset( $parts['scheme'] ) && ! in_array( strtolower( $parts['scheme'] ), array( 'http', 'https' ), true ) ) ) {
			return 0;
		}
		if ( isset( $parts['host'] ) && ! in_array( strtolower( rtrim( $parts['host'], '.' ) ), self::hosts(), true ) ) {
			return 0;
		}
		$url = isset( $parts['host'] ) ? $href : WP_Http::make_absolute_url( $href, home_url( '/' ) );
		$url = strtok( $url, '#' );
		if ( ! isset( self::$targets[ $url ] ) ) {
			self::$targets[ $url ] = (int) url_to_postid( $url );
		}
		return self::$targets[ $url ];
	}

	/** Hosts of this site, including per-language domains.
	 * @return array Lower-case host names.
	 */
	private static function hosts() {
		static $hosts = null;
		if ( null === $hosts ) {
			$hosts = array( strtolower( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ) );
			foreach ( pll_languages_list( array( 'fields' => 'slug' ) ) as $slug ) {
				$hosts[] = strtolower( (string) wp_parse_url( pll_home_url( $slug ), PHP_URL_HOST ) );
			}
			$hosts = array_values( array_unique( array_filter( $hosts ) ) );
		}
		return $hosts;
	}

	/** Link two content items as translations after the administrator confirmed it.
	 * @param int $source    Item whose group is missing a language.
	 * @param int $candidate Item to add to that group.
	 * @return string|WP_Error Confirmation text or error.
	 */
	public static function link( $source, $candidate ) {
		$a = get_post( $source );
		$b = get_post( $candidate );
		if ( ! $a || ! $b || $a->ID === $b->ID ) {
			return new WP_Error( 'mlpc_missing', __( 'Content not found.', 'multilingual-publishing-check' ) );
		}
		if ( ! current_user_can( 'edit_post', $a->ID ) || ! current_user_can( 'edit_post', $b->ID ) ) {
			return new WP_Error( 'mlpc_permission', __( 'You need permission to edit both items.', 'multilingual-publishing-check' ) );
		}
		if ( $a->post_type !== $b->post_type || ! pll_is_translated_post_type( $a->post_type ) ) {
			return new WP_Error( 'mlpc_type', __( 'Both items must be of the same translated content type.', 'multilingual-publishing-check' ) );
		}
		$lang_a = pll_get_post_language( $a->ID, 'slug' );
		$lang_b = pll_get_post_language( $b->ID, 'slug' );
		if ( ! $lang_a || ! $lang_b || $lang_a === $lang_b ) {
			return new WP_Error( 'mlpc_language', __( 'Both items need a language, and the languages must differ.', 'multilingual-publishing-check' ) );
		}
		$group_a = self::group( $a->ID, $lang_a );
		$group_b = self::group( $b->ID, $lang_b );
		if ( array_intersect_key( $group_a, $group_b ) ) {
			return new WP_Error( 'mlpc_conflict', __( 'Both translation groups already contain a language in common. Nothing was changed.', 'multilingual-publishing-check' ) );
		}
		$merged = array();
		foreach ( $group_a + $group_b as $slug => $post ) {
			$merged[ $slug ] = $post->ID;
		}
		pll_save_post_translations( $merged );
		if ( (int) pll_get_post( $a->ID, $lang_b ) !== $b->ID ) {
			return new WP_Error( 'mlpc_failed', __( 'Polylang did not save the translation link.', 'multilingual-publishing-check' ) );
		}
		$names = array_intersect_key( self::languages(), $merged );
		/* translators: %s: comma-separated language names. */
		return sprintf( __( 'Linked. The translation group now contains: %s. Run the scan again to refresh the report.', 'multilingual-publishing-check' ), implode( ', ', $names ) );
	}

	/** One report row.
	 * @param WP_Post $post      Content item.
	 * @param array   $languages Site languages.
	 * @param string  $code      Rule identifier.
	 * @param string  $message   Finding.
	 * @param array   $extra     More fields for the display (coverage, address of a fix).
	 * @return array Row.
	 */
	private static function row( $post, $languages, $code, $message, $extra = array() ) {
		$lang = pll_get_post_language( $post->ID, 'slug' );
		return array(
			'post_id'     => $post->ID,
			'title'       => self::title( $post ),
			'lang'        => $lang ? self::name( $lang, $languages ) : '—',
			'lang_slug'   => $lang ? (string) $lang : '',
			'status'      => self::status( $post ),
			'post_status' => $post->post_status,
			'edit'        => (string) get_edit_post_link( $post->ID, 'raw' ),
			'code'        => $code,
			'message'     => $message,
			'candidates'  => array(),
		) + $extra;
	}

	/** Language name for a slug.
	 * @param string $slug      Language slug.
	 * @param array  $languages Site languages.
	 * @return string
	 */
	private static function name( $slug, $languages ) {
		return isset( $languages[ $slug ] ) ? $languages[ $slug ] : $slug;
	}

	/** Title or placeholder.
	 * @param WP_Post $post Content item.
	 * @return string
	 */
	private static function title( $post ) {
		return '' !== $post->post_title ? $post->post_title : __( '(no title)', 'multilingual-publishing-check' );
	}

	/** Readable status, with the date for scheduled content.
	 * @param WP_Post $post Content item.
	 * @return string
	 */
	private static function status( $post ) {
		switch ( $post->post_status ) {
			case 'publish':
				return __( 'published', 'multilingual-publishing-check' );
			case 'future':
				/* translators: %s: publication date. */
				return sprintf( __( 'scheduled for %s', 'multilingual-publishing-check' ), mysql2date( get_option( 'date_format' ), $post->post_date ) );
			case 'draft':
				return __( 'a draft', 'multilingual-publishing-check' );
			case 'pending':
				return __( 'pending review', 'multilingual-publishing-check' );
			case 'private':
				return __( 'private', 'multilingual-publishing-check' );
			case 'trash':
				return __( 'in the trash', 'multilingual-publishing-check' );
		}
		return $post->post_status;
	}

	/** Whether two featured images are the same file or Polylang translations of one another.
	 * @param int $a Attachment ID.
	 * @param int $b Attachment ID.
	 * @return bool
	 */
	private static function same_image( $a, $b ) {
		if ( ! $a || ! $b ) {
			return false;
		}
		if ( $a === $b ) {
			return true;
		}
		$group = pll_get_post_translations( $a );
		return is_array( $group ) && in_array( $b, array_map( 'intval', $group ), true );
	}

	/** Numbers in a title, for matching "Part 3" with "Teil 3".
	 * @param string $title Title.
	 * @return array
	 */
	private static function numbers( $title ) {
		return preg_match_all( '/\d+/', $title, $matches ) ? array_unique( $matches[0] ) : array();
	}
}
